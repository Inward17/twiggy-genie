import pytest

from app import catalog
from app.catalog import DISHES, RESTAURANTS
from app.guards import (ALLERGENS, DIETS, Refusal, Rules, acknowledgements, dish_blocks, effective_allergens,
                        normalise_allergens, normalise_city, normalise_diet)


def test_every_dish_against_every_diet_and_allergen():
    for d in DISHES.values():
        for diet in DIETS:
            for allergen in ALLERGENS:
                allowed = not dish_blocks(d, Rules(frozenset([diet]), frozenset([allergen])))
                diet_ok = {"veg": d.veg_type == "veg", "jain": d.jain_friendly,
                           "eggetarian": d.veg_type != "nonveg", "nonveg": True}[diet]
                assert allowed == (diet_ok and allergen not in effective_allergens(d))


def test_normalising():
    assert normalise_allergens(["Peanuts", "tree nuts", "Milk", "prawns"]) == {"peanut", "tree_nut", "dairy", "shellfish"}
    assert normalise_allergens(["nuts"]) == {"peanut", "tree_nut"}
    assert normalise_diet("Non-Veg") == "nonveg" and normalise_diet("vegetarian") == "veg"
    assert normalise_city("bangalore") == "Bengaluru"
    with pytest.raises(Refusal, match="UNKNOWN_ALLERGEN"):
        normalise_allergens(["kryptonite"])


def test_limit_is_strictly_above_2000():
    assert acknowledgements(2000, None) == []
    assert len(acknowledgements(2001, None)) == 1
    assert len(acknowledgements(2001, 500)) == 2


def test_rules_only_tighten():
    r = Rules(frozenset(["veg"])).tighten(diets=["nonveg"], allergens=["soy"])
    assert "veg" in r.diets and "soy" in r.allergens


def find(city, rules=Rules(), **kw):
    lat, lng = catalog.CITY_CENTRES[city]
    return catalog.search(city=city, lat=lat, lng=lng, rules=rules, **kw)


def test_search_filters_hold():
    rules = Rules(frozenset(["veg"]), frozenset(["peanut"]))
    res = find("Bengaluru", rules, max_price=300, max_eta_minutes=30, min_spice=3)
    assert res.hits
    for h in res.hits:
        assert h.restaurant.is_open and h.restaurant.city == "Bengaluru"
        for d in h.dishes:
            assert d.price <= 300 and d.spice_level >= 3 and d.prep_minutes + h.travel <= 30 and not dish_blocks(d, rules)


def test_search_text():
    assert all("Chicken Biryani" in d.name for h in find("Mumbai", query="chicken biriyani").hits for d in h.dishes)
    assert "Nothing called" in find("Pune", query="paneer biryanis").notes[0]
    assert "unsafe" in find("Pune", Rules(allergens=frozenset(["soy"])), query="chinese").notes[0]
    res = find("Bengaluru", query="Spice House 7")
    assert not res.hits and "R007" in " ".join(res.notes)
    assert [h.restaurant.id for h in find("Bengaluru", query="Dosa Junction 7").hits] == ["R007"]


def test_descriptions_never_loaded():
    assert not any(hasattr(r, "description") for r in RESTAURANTS.values())
