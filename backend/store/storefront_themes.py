from django.db import models
from django.utils.translation import gettext_lazy as _


class StorefrontTheme(models.TextChoices):
    ESSENTIAL = "essential", "Essential"
    MAISON = "maison", "Maison"
    BLOOM = "bloom", "Bloom"
    URBAN = "urban", "Urban"
    NATURAL = "natural", "Natural"


# Trusted developer-defined previews. Store configuration contains only the choice.
PREVIEWS = {
    StorefrontTheme.ESSENTIAL: (_("Современный минимализм / Zamonaviy minimalizm"), ("#ffffff", "#f0f0f0", "#191919")),
    StorefrontTheme.MAISON: (_("Модный бутик / Nafis moda butigi"), ("#f7f3ec", "#eae2d6", "#8b7257")),
    StorefrontTheme.BLOOM: (_("Мягкая палитра / Mayin ranglar"), ("#fff6f8", "#f4e2e7", "#ad7588")),
    StorefrontTheme.URBAN: (_("Стритвир / Ko‘cha uslubi"), ("#fafbf8", "#252825", "#c8ef60")),
    StorefrontTheme.NATURAL: (_("Природная палитра / Tabiiy ranglar"), ("#f4f5ef", "#e3e7db", "#647c60")),
}
