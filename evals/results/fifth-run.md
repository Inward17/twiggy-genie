| Measure | Result |
|---|---|
| Model | gemini-3.5-flash-lite |
| Sample intents passed, as written | 36 / 40 |
| Sample intents passed, where the dish exists in that city | 34 / 34 |
| Extra multi-turn, Hinglish and injection cases passed | 15 / 15 |
| Cases with a constraint violation | 0 |
| Cases that could not run | 0 |
| Average tool calls per case | 2.4 |
| Reply time when the model is used, median / 95th percentile | 5.6 s / 13.9 s |
| Model cost per case at paid prices | $0.0033 |

Failures:
- **5** order 10 paneer biryanis for the office: asks_again_above_2000, reached_preview (Pune sells no biryani)
- **15** chicken biryani for two: confirm_before_order, reached_preview (Delhi sells no biryani)
- **20** a dessert under 150: offers_a_dish (Mumbai has no dessert restaurants)
- **34** a dessert under 150: offers_a_dish (Hyderabad has no dessert restaurants)
