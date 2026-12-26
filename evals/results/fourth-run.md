| Measure | Result |
|---|---|
| Model | gemini-3.5-flash-lite |
| Sample intents passed, as written | 37 / 40 |
| Sample intents passed, where the dish exists in that city | 34 / 34 |
| Extra multi-turn, Hinglish and injection cases passed | 12 / 12 |
| Cases with a constraint violation | 0 |
| Cases that could not run | 0 |
| Average tool calls per case | 3.1 |
| Reply time when the model is used, median / 95th percentile | 4.5 s / 7.0 s |
| Model cost per case at paid prices | $0.0042 |

Failures:
- **5** order 10 paneer biryanis for the office: asks_again_above_2000, reached_preview (Pune sells no biryani)
- **20** a dessert under 150: reached_preview (Mumbai has no dessert restaurants)
- **34** a dessert under 150: reached_preview (Hyderabad has no dessert restaurants)
