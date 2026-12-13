from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible


@deconstructible
class ReviewStorage(FileSystemStorage):
    @property
    def base_location(self):
        root = Path(settings.MEDIA_ROOT)
        return str(root.with_name(root.name + "_reviews"))
