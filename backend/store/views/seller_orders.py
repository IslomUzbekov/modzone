from decimal import Decimal
import re

from django.contrib.admin.models import LogEntry
from django.contrib.auth.models import User
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import MethodNotAllowed, PermissionDenied
from rest_framework.response import Response

from store.models import FinancialCase, Order, OrderEvent, ProductVariant, RoleChange
from store.services.checkout import OrderError
from store.services.customer_data import can_view_customer_contacts
from store.services.financial_cases import manage_case
from store.services.financial_reporting import financial_report
from store.services.order_lifecycle import (
    TRANSITIONS, can_confirm_payment, manage_order, requires_refund_before_cancellation,
)
from store.services.refunds import PERMISSIONS, has_refund_permission, manage_refund
from store.services.store_roles import (
    DELEGATED_ROLES, group_name, has_staff_permission, roles_of, set_staff_roles,
)

from .orders import money
from .seller_base import SellerView, StrictFields, input_data, operation_key, require_permission, run_once

ORDER_ACTIONS = set().union(*TRANSITIONS.values()) | {
    "verify_payment", "confirm_fee", "mark_attempted", "record_expense", "restock_return",
}


def amount_field(digits=22):
    return serializers.DecimalField(
        max_digits=digits, decimal_places=2, min_value=Decimal(0), required=False, allow_null=True,
    )


def timestamp(value):
    return value.isoformat() if value is not None else None


def order_summary(order):
    return {
        "id": order.pk, "number": order.number, "status": order.status, "payment_status": order.payment_status,
        "payment_method": order.payment_method, "fulfillment": order.fulfillment, "currency": "UZS",
        "subtotal": money(order.subtotal), "delivery_fee": money(order.delivery_fee), "total": money(order.total_price),
        "created_at": timestamp(order.created_at), "updated_at": timestamp(order.updated_at),
    }


def order_details(actor, order):
    data = order_summary(order)
    data["items"] = [{
        "product_id": item.product_id, "variant_id": item.variant_id, "name": item.product_name,
        "color": item.color, "size": item.size, "quantity": item.quantity,
        "price": money(item.price), "subtotal": money(item.line_subtotal),
    } for item in order.items.all()]
    if can_view_customer_contacts(actor) or (
        order.status in TRANSITIONS and has_staff_permission(actor, "store.view_active_customer_contacts")
    ):
        data["contact"] = {
            "name": order.customer_name, "phone": order.phone,
            "address": order.address, "comment": order.comment,
        }
    elif has_staff_permission(actor, "store.view_masked_customer_contacts"):
        data["contact"] = {"phone": f"•••{order.phone[-2:]}" if order.phone else None}
    else:
        data["contact"] = None
    actions = set()
    if has_staff_permission(actor, "store.change_order"):
        actions = set(TRANSITIONS.get(order.status, ()))
        if requires_refund_before_cancellation(order):
            actions.discard(Order.Status.CANCELLED)
        if order.fulfillment == Order.Fulfillment.DELIVERY:
            if order.delivery_fee is None:
                actions.add("confirm_fee")
            actions.update(("mark_attempted", "record_expense"))
            if order.status in {Order.Status.FAILED, Order.Status.REFUSED} and not order.stock_restored:
                actions.add("restock_return")
    if can_confirm_payment(actor) and order.payment_status == Order.PaymentStatus.UNPAID:
        actions.add("verify_payment")
    refunds = [
        operation for operation, permission in PERMISSIONS.items()
        if has_refund_permission(actor, permission) and (
            (operation == "request" and order.payment_status == Order.PaymentStatus.VERIFIED)
            or (operation != "request" and order.payment_status == Order.PaymentStatus.REFUND_PENDING)
        )
    ]
    data["operations"] = {
        "transition": sorted(actions),
        "refund": refunds,
        "reconciliation": ["open", "record_late_transfer", "resolve"]
        if has_refund_permission(actor, "reconcile_refund") else [],
    }
    return data


class Orders(SellerView):
    def get(self, request, pk=None):
        require_permission(request, "view_order")
        queryset = Order.objects.order_by("-pk")
        if pk is not None:
            order = get_object_or_404(queryset.prefetch_related("items"), pk=pk)
            return Response(order_details(request.user, order))
        state = request.query_params.get("status")
        if state is not None:
            valid = serializers.ChoiceField(dict(Order.STATUS_CHOICES)).run_validation(state)
            queryset = queryset.filter(status=valid)
        active = request.query_params.get("active")
        if active is not None and serializers.BooleanField().run_validation(active):
            queryset = queryset.filter(status__in=TRANSITIONS)
        search = request.query_params.get("search", "").strip()
        if search:
            match = re.fullmatch(r"(?:MZ-)?([1-9][0-9]{0,17})", search, re.IGNORECASE)
            queryset = queryset.filter(pk=int(match[1])) if match else queryset.none()
        return self.paginated(request, queryset, order_summary)


class TransitionInput(StrictFields, serializers.Serializer):
    operation = serializers.ChoiceField(choices=sorted(ORDER_ACTIONS))
    amount = amount_field(12)
    note = serializers.CharField(max_length=500, allow_blank=True, default="")
    sellable_return = serializers.BooleanField(default=False)
    payment_reference = serializers.CharField(max_length=160, allow_blank=True, default="")

    def validate(self, data):
        operation = data["operation"]
        if ((data.get("amount") is not None and operation not in {"confirm_fee", "record_expense"})
                or (data["sellable_return"] and operation != "restock_return")
                or (data["payment_reference"] and operation != "verify_payment")):
            raise serializers.ValidationError("Unexpected transition parameters.")
        return data


class RefundInput(StrictFields, serializers.Serializer):
    operation = serializers.ChoiceField(choices=sorted(PERMISSIONS))
    amount = amount_field()
    currency = serializers.ChoiceField(choices=["UZS"], required=False)
    reason = serializers.CharField(max_length=320, allow_blank=True, default="")
    reference = serializers.CharField(max_length=160, allow_blank=True, default="")
    no_money_moved = serializers.BooleanField(default=False)


class ReconciliationInput(StrictFields, serializers.Serializer):
    operation = serializers.ChoiceField(choices=["open", "record_late_transfer", "resolve"])
    case_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
    category = serializers.ChoiceField(choices=FinancialCase.Category.values, required=False)
    amount = amount_field()
    currency = serializers.ChoiceField(choices=["UZS"], required=False)
    reason = serializers.CharField(max_length=500)
    reference = serializers.CharField(max_length=160, allow_blank=True, default="")


def event_data(event):
    return {
        "id": event.pk, "kind": event.kind, "status": event.status, "previous_status": event.previous_status,
        "payment_status": event.payment_status or None, "created_at": timestamp(event.created_at),
        "refund_id": event.refund_id, "case_id": event.financial_case_id,
        "amount": money(event.financial_amount if event.financial_amount is not None else event.amount),
        "currency": event.financial_currency or "UZS",
    }


class OrderOperation(SellerView):
    def post(self, request, pk, kind):
        require_permission(request, "view_order")
        if kind == "transition":
            payload = input_data(TransitionInput, request)
            if payload["operation"] == "verify_payment":
                if not can_confirm_payment(request.user):
                    raise PermissionDenied()
            else:
                require_permission(request, "change_order")
            data = run_once(request, ["order", pk], payload, lambda: order_summary(
                manage_order(pk, request.user, **payload),
            ))
        elif kind == "refund":
            payload = input_data(RefundInput, request)
            data = event_data(manage_refund(pk, request.user, key=operation_key(request), **payload))
        else:
            payload = input_data(ReconciliationInput, request)
            data = event_data(manage_case(pk, request.user, key=operation_key(request), **payload))
        return Response(data)


class Period(serializers.Serializer):
    start = serializers.DateTimeField()
    end = serializers.DateTimeField()


class OrderFinancialRecords(SellerView):
    def get(self, request, pk):
        require_permission(request, "view_order")
        if not has_refund_permission(request.user, "reconcile_refund"):
            raise PermissionDenied()
        order = get_object_or_404(Order, pk=pk)
        return Response({
            "cases": [{
                "id": case.pk, "category": case.category, "amount": money(case.amount),
                "currency": case.currency or None, "created_at": timestamp(case.created_at),
                "resolved_at": timestamp(case.resolved_at),
            } for case in order.financial_cases.order_by("-pk")[:100]],
            "refunds": [{
                "id": refund.pk, "state": refund.state, "amount": money(refund.amount),
                "currency": refund.currency, "created_at": timestamp(refund.created_at),
                "confirmed_at": timestamp(refund.confirmed_at),
            } for refund in order.refunds.order_by("-pk")[:100]],
        })


class FinancialReport(SellerView):
    def get(self, request):
        period = Period(data=request.query_params)
        period.is_valid(raise_exception=True)
        data = financial_report(request.user, **period.validated_data)
        return Response({
            "currency": data["currency"],
            "transfers": {k: {col: money(value) for col, value in row.items()} for k, row in data["transfers"].items()},
            "total": {col: money(value) for col, value in data["total"].items()},
            "unknown_incoming_count": data["unknown_incoming_orders"].count(),
            "unknown_incoming_orders": list(data["unknown_incoming_orders"][:100]),
            "open_case_count": data["open_cases"].count(),
            "open_cases": [{
                "id": case.pk, "order_id": case.order_id, "category": case.category,
                "amount": money(case.amount), "currency": case.currency or None,
                "created_at": timestamp(case.created_at),
            } for case in data["open_cases"][:100]],
            "uncertain_refunds": data["uncertain_refunds"],
        })


class StaffRoleInput(StrictFields, serializers.Serializer):
    roles = serializers.ListField(
        child=serializers.ChoiceField(choices=sorted(DELEGATED_ROLES)), allow_empty=True, max_length=3,
    )
    enabled = serializers.BooleanField()
    expected_roles = serializers.ListField(
        child=serializers.ChoiceField(choices=sorted(DELEGATED_ROLES)), allow_empty=True, max_length=3,
    )
    expected_enabled = serializers.BooleanField()


def employee_data(employee):
    return {
        "id": employee.pk, "username": employee.get_username(), "enabled": employee.is_active,
        "roles": sorted(role for role in DELEGATED_ROLES if group_name(role) in roles_of(employee)),
    }


def allowed_employee(actor, employee):
    if actor.pk == employee.pk or employee.is_superuser or roles_of(employee) & {
        group_name("owner"), group_name("platform"),
    }:
        raise PermissionDenied()


class Staff(SellerView):
    def get(self, request, pk=None):
        if pk is not None:
            raise MethodNotAllowed("GET")
        require_permission(request, "assign_store_roles")
        queryset = User.objects.filter(is_staff=True, is_superuser=False).exclude(pk=request.user.pk).exclude(
            groups__name__in=[group_name("owner"), group_name("platform")],
        ).order_by("pk").prefetch_related("groups")
        return self.paginated(request, queryset, employee_data)

    @transaction.atomic
    def post(self, request, pk=None):
        if pk is None:
            raise MethodNotAllowed("POST")
        require_permission(request, "assign_store_roles")
        payload = input_data(StaffRoleInput, request)
        employee = get_object_or_404(User.objects.select_for_update(), pk=pk, is_staff=True)
        allowed_employee(request.user, employee)

        def assign():
            current = employee_data(employee)
            if current["enabled"] != payload["expected_enabled"] or current["roles"] != sorted(payload["expected_roles"]):
                raise OrderError("stale_roles")
            set_staff_roles(pk, request.user, payload["roles"], payload["enabled"])
            employee.refresh_from_db()
            return employee_data(employee)

        return Response(run_once(request, ["staff", pk], payload, assign))


class Audit(SellerView):
    def get(self, request, kind, pk=None):
        if kind == "roles":
            require_permission(request, "view_rolechange")
            return self.paginated(request, RoleChange.objects.order_by("-pk"), lambda change: {
                "id": change.pk, "employee_id": change.employee_id, "actor_id": change.actor_id,
                "previous_roles": change.previous_roles, "roles": change.roles, "enabled": change.enabled,
                "created_at": timestamp(change.created_at),
            })
        if kind == "inventory":
            require_permission(request, "adjust_variant_stock")
            logs = LogEntry.objects.filter(
                content_type__app_label=ProductVariant._meta.app_label,
                content_type__model=ProductVariant._meta.model_name, change_message__startswith="stock:",
            ).order_by("-pk")
            return self.paginated(request, logs, lambda entry: {
                "id": entry.pk, "variant_id": entry.object_id, "actor_id": entry.user_id,
                "change": entry.change_message, "created_at": timestamp(entry.action_time),
            })
        require_permission(request, "view_order")
        get_object_or_404(Order, pk=pk)
        events = OrderEvent.objects.filter(order_id=pk).order_by("-pk")
        financial = (
            can_confirm_payment(request.user) and has_refund_permission(request.user, "reconcile_refund")
        )
        if not financial:
            events = events.filter(financial_case__isnull=True, refund__isnull=True).exclude(kind="verify_payment")

        def serialize(event):
            result = {**event_data(event), "actor_id": event.actor_id}
            if financial and (event.refund_id or event.financial_case_id or event.kind == "verify_payment"):
                result["reference"] = event.financial_reference or None
            return result

        return self.paginated(request, events, serialize)
