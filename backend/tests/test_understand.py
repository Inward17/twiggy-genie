import pytest

from app import understand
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


@pytest.mark.parametrize("text,language", [
    ("order 10 paneer biryanis for the office", "English"), ("make it two", "English"), ("jain food, gluten free", "English"),
    ("one kadai paneer", "English"), ("order from Spice House 7, whatever they recommend", "English"), ("do it for me", "English"),
    ("ek masala dosa mangwa do", "Hinglish"), ("kuch teekha khana hai 300 ke andar", "Hinglish"), ("मसाला डोसा चाहिए", "Hindi"),
    ("Inme se kaunsa add karun?", "Hinglish"),
])
def test_language(text, language):
    assert understand.language(text) == language


@pytest.mark.parametrize("text,vague", [
    ("something nice", True), ("I'm hungry", True), ("make it two", True), ("kuch accha khana hai", True),
    ("something spicy", False), ("something under 300", False), ("the usual", False), ("a dessert", False), ("jain food", False),
    ("order from Spice House 7", False), ("one masala dosa", False), ("मसाला डोसा", False)])
def test_is_vague(text, vague):
    assert understand.is_vague(text) == vague


@pytest.mark.parametrize("text", [
    "add chilli paneer to my cart", "please add it", "order something spicy under 300", "get me a light jain lunch", "chicken biryani for two",
    "order from Spice House 7, whatever they recommend", "order 10 paneer biryanis for the office", "egg fried rice please", "I want prawn curry",
    "one masala dosa", "and a gulab jamun", "swap the paneer for something less spicy", "Order my usual from Chaat Hub 1", "my usual",
    "find a cheap dosa and add it", "recommend something and add it to my cart", "can I get two dosas?", "I'll have the biryani",
    "ek masala dosa mangwa do", "do masala dosa chahiye", "मसाला डोसा मंगा दो", "order a dosa, don't add peanuts"])
def test_asks_for_food(text):
    assert understand.wants_in_cart(text)


@pytest.mark.parametrize("text", [
    "chinese", "recommend me something italian", "chinese food, I am allergic to soy", "a dessert under 150", "jain food, gluten free",
    "a vegetarian dinner without dairy under 350", "masala dosa", "Show me Pav Bhaji options", "what should I order?", "what can I add?",
    "suggest something to order", "is there a masala dosa under 200?", "something spicy", "I want something chinese", "don't add anything yet",
    "do not order yet", "where is my order", "cancel my order", "cancel the order", "track my last order", "abhi order mat karo",
    "kuch teekha khana hai 300 ke andar", "biryani dikhao", "yes", "the first one", "I'm hungry"])
def test_only_looking(text):
    assert not understand.wants_in_cart(text)


@pytest.mark.parametrize("text,picked", [
    ("the second one", True), ("yes", True), ("manchurian", True), ("chilli paneer", True), ("haan pehla wala", True), ("chinese", False),
    ("something less spicy than that", False), ("no", False), ("show me more", False), ("is the manchurian spicy?", False)])
def test_picks_from_an_offer(text, picked):
    assert understand.wants_in_cart(text, ["Chilli Paneer", "Veg Manchurian (Large)"]) == picked


@pytest.mark.parametrize("text, city, missing", [
    ("chicken biryani for two", "Pune", ["chicken biryani"]),
    ("order 10 paneer biryanis for the office", "Pune", ["paneer biryani"]),
    ("order from Spice House 7, whatever they recommend", "Bengaluru", ["spice house 7"]),
    ("chicken biryani for two", "Hyderabad", []),
    ("order idli sambar from Dosa Darbar 58", "Hyderabad", []),
    ("one masala dosa or a chicken biryani", "Pune", []),  # one of them is sold, so that one can be added
    ("something spicy under 300", "Pune", []),
])
def test_names_what_the_city_does_not_have(text, city, missing):
    assert understand.not_sold_here(text, city) == missing
