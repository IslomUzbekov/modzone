from django.middleware.locale import LocaleMiddleware
from django.utils import translation


class AdminLocaleMiddleware(LocaleMiddleware):
    """Use Django locale negotiation only for the existing Admin URL tree."""

    def process_request(self, request):
        if request.path_info.startswith('/admin/'):
            return super().process_request(request)
        # Preserve the pre-Admin-i18n language of public API errors/messages.
        translation.activate('en-us')
        request.LANGUAGE_CODE = translation.get_language()

    def process_response(self, request, response):
        if request.path_info.startswith('/admin/'):
            return super().process_response(request, response)
        return response
