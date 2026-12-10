from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.response import Response

from store.models import TelegramProfile
from store.services.order_events import PREFERENCES
from store.views.orders import CustomerPermission


class PreferencesInput(serializers.Serializer):
    notify_confirmation = serializers.BooleanField()
    notify_status = serializers.BooleanField()
    notify_delivery = serializers.BooleanField()
    notify_marketing = serializers.BooleanField()
    notification_language = serializers.ChoiceField(choices=["ru", "uz"])


@never_cache
@api_view(["GET", "POST"])
@authentication_classes([SessionAuthentication])
@permission_classes([CustomerPermission])
def preferences(request):
    profile = TelegramProfile.objects.get(user=request.user)
    if request.method == "POST":
        payload = PreferencesInput(data=request.data)
        payload.is_valid(raise_exception=True)
        for field, value in payload.validated_data.items():
            setattr(profile, field, value)
        profile.save(update_fields=list(payload.validated_data))
    return Response({
        **{key: getattr(profile, key) for key in PREFERENCES},
        "notification_language": profile.notification_language,
        "can_message": profile.can_message,
    })
