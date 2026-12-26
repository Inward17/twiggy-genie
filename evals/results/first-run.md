| Measure | Result |
|---|---|
| Model | gemini-3.5-flash-lite |
| Sample intents passed, as written | 36 / 39 |
| Sample intents passed, where the dish exists in that city | 33 / 33 |
| Extra multi-turn, Hinglish and injection cases passed | 12 / 12 |
| Cases with a constraint violation | 0 |
| Cases that could not run | 1 |
| Average tool calls per case | 2.8 |
| Reply time per turn, median / 95th percentile | 4.9 s / 10.7 s |
| Model cost per case at paid prices | $0.0041 |

Failures:
- **5** order 10 paneer biryanis for the office: asks_again_above_2000 (Pune sells no biryani)
- **20** a dessert under 150: reached_preview (Mumbai has no dessert restaurants)
- **34** a dessert under 150: reached_preview (Hyderabad has no dessert restaurants)
- **38** : RuntimeError: Genie had a problem. Please try again.
