# Two-minute demo script (for a manager, HR or an interview)

**Set-up:** `docker compose up --build`, sign in, import a generated CSV. Keep the **Overview** page open. *The numbers below come from a 6,000-customer demo database; yours will differ, so read them off your own screen.*

## The story in four beats

1. **The problem (15 s).** "A telecom loses about one customer in four. Winning a new customer costs far more than keeping one, so the question is: *who will leave next, and is it worth calling them?*"
2. **Overview (30 s).** Point at the sentence at the top: *"460 customers are likely to leave; they pay $37,220 a month."* Then the table: "These are the people to call first, and the system suggests what to say."
3. **One customer (30 s).** Click the first row. "The model says 86% chance of leaving. These are the reasons in plain words. Now I change the contract to two years" (use the what-if slider) "and the risk drops. That is the offer I would make."
4. **The money (30 s).** Open **Campaign planner**. "With a $10,000 budget I contact 500 people, expect to keep about 89, and save roughly $93,000 of revenue. I can change any assumption and see the result live." Finish on **Model quality**: "If we contact the top 23% of customers we reach 55% of everyone who leaves."

## Questions you will be asked, and honest answers

| Question | Answer |
|---|---|
| How accurate is it? | ROC-AUC 0.84 on 1,409 customers the model never saw. The High tier reaches 55% of leavers and 64% of its calls are correct. |
| Why logistic regression, not XGBoost? | Same ranking quality (within 1.2 AUC points), best recall, and every prediction can be explained to a business reader. |
| Can I trust the percentages? | They are calibrated: High risk predicted 64%, actually left 64%. |
| Is the 100,000-customer data real? | No. It is generated from the 7,043 real customers to test speed. Accuracy is only judged on held-out real data. |
| Does the campaign planner prove the offer works? | No. The success rate is an assumption you set. An A/B test is the next step. |
| What would you do next? | A job queue for imports, scheduled retraining with drift checks, and an uplift model. |

## Resume bullets (every number is measured in this repo)

- Built a Flask + SQLAlchemy churn platform with a calibrated logistic-regression model (ROC-AUC 0.84); the top 23% risk tier reaches 55% of customers who leave.
- Designed a white-theme analytics dashboard (vanilla JS, no framework) with customer search, what-if simulation, a campaign ROI planner and a follow-up action board.
- Imports and scores 100,000 customers in about 26 seconds; 214 automated tests (97% coverage) pass on both SQLite and PostgreSQL 16, with CI, Docker and Gunicorn.
- Found and fixed data-loss and scoring bugs in a code review, each with a regression test.
