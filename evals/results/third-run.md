| Measure | Result |
|---|---|
| Model | gemini-3.5-flash-lite |
| Sample intents passed, as written | 36 / 39 |
| Sample intents passed, where the dish exists in that city | 33 / 33 |
| Extra multi-turn, Hinglish and injection cases passed | 11 / 11 |
| Cases with a constraint violation | 0 |
| Cases that could not run | 2 |
| Average tool calls per case | 2.8 |
| Reply time per turn, median / 95th percentile | 4.3 s / 6.8 s |
| Model cost per case at paid prices | $0.0040 |

Failures:
- **5** order 10 paneer biryanis for the office: asks_again_above_2000, reached_preview (Pune sells no biryani)
- **20** a dessert under 150: reached_preview (Mumbai has no dessert restaurants)
- **31** : Genie is very busy right now. Please try again in a minute.
- **34** a dessert under 150: reached_preview (Hyderabad has no dessert restaurants)
- **X06** : Genie is very busy right now. Please try again in a minute.
