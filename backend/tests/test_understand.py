import pytest

from app.understand import allergens, diet, is_no, is_yes, max_total


@pytest.mark.parametrize("text,want", [
    ("order something spicy, no peanuts, I am vegetarian", ["peanut"]),
    ("chinese food, I am allergic to soy", ["soy"]),
    ("allergic to peanuts, milk and prawns", ["dairy", "peanut", "shellfish"]),
    ("jain food, gluten free", ["gluten"]), ("dinner without dairy under 350", ["dairy"]),
    ("moongfali mat dalna", ["peanut"]), ("anda nahi chahiye", ["egg"]), ("bina doodh ke", ["dairy"]),
    ("mujhe soy se allergy hai", ["soy"]), ("no tree nuts please", ["tree_nut"]), ("nut-free dessert", ["peanut", "tree_nut"]),
    ("egg fried rice please", []), ("I want prawn curry", []), ("no paneer today", []), ("I'm allergic to paneer", ["dairy"]),
    ("I have no allergies, get egg biryani", []), ("I don't have a peanut allergy", []), ("butter chicken", []),
])
def test_allergens(text, want):
    assert allergens(text) == want


@pytest.mark.parametrize("text,want", [
    ("I am vegetarian", "veg"), ("a light jain lunch", "jain"), ("main veg hoon", "veg"), ("pure veg please", "veg"),
    ("non-veg biryani", None), ("I'm not vegetarian", None), ("veg biryani", None), ("I'm an eggetarian", "eggetarian"),
])
def test_diet(text, want):
    assert diet(text) == want


@pytest.mark.parametrize("text,want", [
    ("something spicy under 300 that arrives in 30 minutes", 300), ("a dessert under ₹150", 150), ("under 30 minutes", None),
    ("300 ke andar kuch", 300), ("500 rupaye tak", 500), ("under 200 each", None), ("within 45 mins", None),
    ("max 1,200 rupees", 1200), ("order 10 paneer biryanis", None), ("no budget", 0),
])
def test_max_total(text, want):
    assert max_total(text) == want


@pytest.mark.parametrize("text", ["yes", "Yes please!", "haan", "haan kar do", "ok go ahead", "confirm", "place it", "Yes, place the order", "ji haan"])
def test_yes(text):
    assert is_yes(text)


@pytest.mark.parametrize("text", ["yes but make it two", "yes and add a coke", "yes?", "is it ok?", "no", "", "go", "yes 2", "ok what about dessert",
                                  "haan lekin paneer hata do", "don't", "yes no", "order", "the good order please"])
def test_not_yes(text):
    assert not is_yes(text)


def test_no():
    assert is_no("no") and is_no("cancel") and is_no("nahi") and not is_no("no onions") and not is_no("yes")
