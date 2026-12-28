# Finance module: setup and upkeep

## 1. Razorpay (once for test mode, once for live mode)

1. In the backend's environment variables set:

   | Name | Value |
   |---|---|
   | `RAZORPAY_KEY_ID` | Key ID from Razorpay |
   | `RAZORPAY_KEY_SECRET` | Key secret from Razorpay |
   | `RAZORPAY_WEBHOOK_SECRET` | A long random text that you choose |
   | `RAZORPAY_WEBHOOK_URL` | Optional. Only to show a different address in the CMS |

2. In Razorpay, open Webhooks and add `https://<backend>/api/webhook/razorpay` with the same secret. Tick these events:

   `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`,
   `refund.failed`, `payment.dispute.created`, `payment.dispute.under_review`, `payment.dispute.action_required`,
   `payment.dispute.won`, `payment.dispute.lost`, `payment.dispute.closed`, `settlement.processed`

3. In Razorpay's payment capture settings choose automatic capture.
4. Redeploy the backend. The payment setup card in the CMS shows test or live mode, the address and the last payment reported.

Test and live mode have separate keys and separate webhooks. Never put a secret in the code or in a chat.

## 2. Before the first use

- **Website & CMS → Site-wide → Organisation & Documents:** check the bank account, PAN, 12A and 80G numbers. The bank reconciliation page uses this account.
- **Programmes → Initiatives:** enter ISLAH's initiatives. Income and expenses can then be linked to them.
- **Budgets:** enter each work area's yearly budget. Until then it shows "Budget not set".
- **Online Payments:** if it says that membership fees are missing, press the button once. It adds the fees that were paid online before the finance module recorded them.
- **Staff roles:** one person enters an expense or offline income, another person approves it. Nobody can approve their own entry.

## 3. Every month

1. **Online Payments:** look at failed, unfinished and disputed payments. "Check with Razorpay" records a payment that was made but not reported.
2. **Bank Reconciliation:** download the bank statement as CSV and upload it. Razorpay transfers are matched with their payments automatically. Match the rest by hand, or mark a line "Under review" with a note.
3. **Expenses:** approve, return or reject what is waiting, and record payments with their bank reference.
4. **Financial Reports:** choose the period and download PDF or Excel (CSV). They are prepared from ISLAH's own records and are not audited statements.

## 4. Backup

All records are in MongoDB. Bills and other uploaded files are in Cloudflare R2.

- In MongoDB Atlas turn on Cloud Backup if the plan has it. Otherwise make a copy every week with `mongodump --uri "<connection string>" --out <folder>` and keep it outside the server.
- Once every three months restore a copy into a separate test database (`mongorestore`) and compare one month's report with the live CMS.
- Financial records are not deleted. A mistake is corrected with a refund or a reversing entry, so that the history stays.

## 5. Not included

Double-entry accounts, direct bank feeds, statutory statements and tax filing. The CA prepares those from the exported reports.
