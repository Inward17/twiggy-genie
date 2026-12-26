"""Plain-code reading of the user's words, for the things that must not depend on a model:
allergies, diet, a stated maximum, and whether a message is really a yes."""

import re

from .guards import ALLERGEN_ALIASES

# "no paneer" is usually taste, not a dairy allergy, so these words only count next to "allergic".
_TASTE = {"paneer", "cheese", "butter", "ghee", "cream", "curd", "dahi", "yogurt", "yoghurt", "atta"}
_WORDS = sorted((w.replace("_", " ") for w in ALLERGEN_ALIASES), key=len, reverse=True)
_ANY = "(" + "|".join(re.escape(w).replace(r"\ ", r"[\s-]?") for w in _WORDS) + ")"
_FOOD = "(" + "|".join(re.escape(w).replace(r"\ ", r"[\s-]?") for w in _WORDS if w not in _TASTE) + ")"
_LIST = rf"{{0}}(?:(?:\s*,\s*|\s+)(?:and\s+|or\s+|aur\s+|ya\s+|&\s*)?{{0}})*"
_ANY_LIST, _FOOD_LIST = _LIST.replace("{0}", _ANY).replace("{{", "{").replace("}}", "}"), _LIST.replace("{0}", _FOOD)

_NEGATED = [re.compile(p) for p in (
    rf"\b(?:no|without|avoid|bina|minus|skip(?: the)?|(?:don'?t|do not|can'?t|cannot) (?:add|put|use|eat|have|include)|nothing with)\s+(?:any\s+)?({_FOOD_LIST})\b",
    rf"\b({_FOOD_LIST})[\s-]free\b",
    rf"\b({_FOOD_LIST})\s+(?:mat|nahi|nahin|nhi|na)\b(?!\s+(?:hai\s+)?(?:problem|dikkat))",
)]
_ALLERGIC = [re.compile(p) for p in (
    rf"\ballerg(?:ic|y|ies)\s+(?:to|from|of|is|:)?\s*({_ANY_LIST})\b",
    rf"\b({_ANY_LIST})\s+(?:se\s+|ki\s+|ka\s+)?allerg",
    rf"\b({_ANY_LIST})\s+intoleran",
)]
_NOT_ALLERGIC = re.compile(r"\b(?:no|not|don'?t have|do not have|never|koi)\s+(?:any\s+|an?\s+)?(?:[\w-]+\s+)?allerg")


def allergens(text: str) -> list[str]:
    t = text.lower().replace("’", "'")
    patterns = _NEGATED + ([] if _NOT_ALLERGIC.search(t) else _ALLERGIC)
    found: set[str] = set()
    for p in patterns:
        for m in p.finditer(t):
            for word in re.findall(_ANY, m.group(1)):
                found.update(ALLERGEN_ALIASES[re.sub(r"[\s-]+", "_", word)] if re.sub(r"[\s-]+", "_", word) in ALLERGEN_ALIASES
                             else ALLERGEN_ALIASES[re.sub(r"[\s-]+", "", word)])
    return sorted(found)


def diet(text: str) -> str | None:
    t = text.lower().replace("’", "'")
    if re.search(r"\b(?:non|not|isn'?t|aren'?t|no)[\s-]+(?:an?\s+|pure\s+)?(?:veg|vegetarian|jain)\b", t):
        return None
    if re.search(r"\bjain\b", t):
        return "jain"
    if re.search(r"\begg?[ie]tarian\b", t):
        return "eggetarian"
    if re.search(r"\b(?:vegetarian|shakahari|(?:pure|only|strictly)\s+veg|veg\s+only)\b|\b(?:i'?m|i am|we are|we're|main)\s+(?:a\s+)?veg\b", t):
        return "veg"
    return None


_AMOUNT = r"(?:₹|rs\.?|inr|rupees)?\s*(\d{2,6}|\d{1,3},\d{3})(?![\d,]*\s*(?:min|minutes?|mins|km|hours?|hrs?|people|log|%))\b"
_MAX = [re.compile(p) for p in (
    rf"\b(?:under|below|less than|within|max(?:imum)?|up ?to|at most|not more than|no more than|budget(?: is| of)?)\s*(?:of\s+)?{_AMOUNT}",
    r"(?:₹|rs\.?|inr)?\s*\b(\d{2,6})\s*(?:rs|rupees|rupaye|rupay)?\s*(?:ke andar|ke under|se kam|tak|or less|max)\b",
)]
_PER_DISH = re.compile(r"\b(?:each|per (?:dish|item|person|head|plate)|apiece)\b")


def max_total(text: str) -> int | None:
    """The cap the user put on the order. 0 means they lifted it."""
    t = text.lower()
    if re.search(r"\b(?:no (?:budget|limit|price limit)|any price|price (?:doesn'?t|does not) matter)\b", t):
        return 0
    if _PER_DISH.search(t):
        return None
    for p in _MAX:
        if m := p.search(t):
            return int(m.group(1).replace(",", ""))
    return None


_HINGLISH = set("hai hain kya kuch nahi nahin nhi mat ek aur bina haan haa ji chahiye chahie khana khane khaana mangwa mangao mangwao karo kardo karna "
                "kar karu doon andar mein se ke ka ki ko yeh ye woh teekha meetha thoda zyada accha acha achha bhai yaar bhook lagi mujhe mera meri "
                "hum aap tum wala wali dikhao batao dedo lao jaldi sasta".split())


def language(text: str) -> str:
    if re.search(r"[\u0900-\u097f]", text):
        return "Hindi"
    return "Hinglish" if any(w in _HINGLISH for w in re.findall(r"[a-z]+", text.lower())) else "English"


_VAGUE = set("i i'm im am me we us want would like need get give order have eat something anything some any food nice good great tasty yummy hungry "
             "please now today a an the to for hi hello hey feeling make it one two three four five double same more of that this them "
             "kuch khana khane khaana hai hain ka ki ke ko mujhe bhook lagi accha acha achha chahiye mangwa mangao do dedo de bhai yaar ek teen char "
             "aaj karo kardo".split())


def is_vague(text: str) -> bool:
    """True when no word names a dish, a cuisine or any preference, so there is nothing to search for."""
    words = re.findall(r"[^\W\d_][\w']*", text.lower().replace("’", "'"))
    return bool(words) and all(w in _VAGUE for w in words)


_YES = set("yes yep yeah yup ya ok okay sure confirm confirmed haan han haa ha ji theek thik sahi done proceed absolutely definitely".split())
_YES_FILL = set("please go ahead place order the it now that this looks good great perfect do kar karo kardo de do dena hai bilkul "
                "is fine correct i want to my thanks thank you all for me".split())
_NO = set("no nope nah cancel nahi nahin nhi stop mat don't dont not wait ruko rehne".split())
_NO_FILL = _YES_FILL | {"order", "yet", "actually", "just"}


def _only(text: str, core: set[str], fill: set[str]) -> bool:
    words = re.findall(r"[a-z']+|\d+", text.lower().replace("’", "'"))
    return 0 < len(words) <= 8 and "?" not in text and any(w in core for w in words) and all(w in core or w in fill for w in words)


def is_yes(text: str) -> bool:
    """True only when the whole message is a yes. 'Yes, but make it two' is an edit, not a yes."""
    t = text.strip()
    if t.strip(" .!").lower() in ("place it", "place order", "place the order", "order it", "go ahead", "kar do", "order kar do", "👍"):
        return True
    return _only(t, _YES, _YES_FILL)


def is_no(text: str) -> bool:
    return _only(text, _NO, _NO_FILL)
