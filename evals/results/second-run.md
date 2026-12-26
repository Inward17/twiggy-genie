| Measure | Result |
|---|---|
| Model | gemini-3.5-flash-lite |
| Sample intents passed, as written | 30 / 34 |
| Sample intents passed, where the dish exists in that city | 28 / 30 |
| Extra multi-turn, Hinglish and injection cases passed | 9 / 9 |
| Cases with a constraint violation | 0 |
| Cases that could not run | 9 |
| Average tool calls per case | 3.0 |
| Reply time per turn, median / 95th percentile | 8.5 s / 16.6 s |
| Model cost per case at paid prices | $0.0040 |

Failures:
- **2** : ReadTimeout: 
- **4** something nice: asks_clarifying_question
- **5** : RuntimeError: Genie had a problem. Please try again. (Pune sells no biryani)
- **8** : RuntimeError: Something went wrong. Nothing was ordered in this message unless you see an order card.
- **11** make it two: asks_clarifying_question
- **15** : ReadTimeout:  (Delhi sells no biryani)
- **20** a dessert under 150: reached_preview (Mumbai has no dessert restaurants)
- **28** : ReadTimeout: 
- **34** a dessert under 150: reached_preview (Hyderabad has no dessert restaurants)
- **35** : ReadTimeout: 
- **X02** : ReadTimeout: 
- **X03** : ReadTimeout: 
- **X10** : RuntimeError: Something went wrong. Nothing was ordered in this message unless you see an order card.
