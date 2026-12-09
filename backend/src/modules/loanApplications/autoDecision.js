// Pure loan-application decision from a credit-score result — no Prisma, so it
// is tested directly (autoDecision.test.js). Bands and the credit limit come from
// the credit-scoring config, so tuning those tunes this rule too.
//
//   activity category Not Applicable                → REJECT (no deliveries in the
//                                                     evaluation period, no loan due)
//   LOW risk and amount within the suggested limit → APPROVE (loan issued)
//   HIGH risk                                      → REJECT
//   anything else (MEDIUM, over the limit, no score) → REVIEW by staff
//
// score: the return of credit.evaluateAndSave, or null if it failed.
// category: the member's activity category from progression.evaluateAndSave, or null.
const peso = (n) => `₱${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

export function autoDecision(score, amount, category = null) {
  if (category === "NOT_APPLICABLE") {
    return { action: "REJECT", reason: "activity category is Not Applicable (no rubber deliveries in the evaluation period and no loan repayments due). Deliver rubber, then apply again." };
  }
  if (!score || score.insufficientActivity) {
    return { action: "REVIEW", reason: "no credit score could be computed yet" };
  }
  const summary = `credit score ${score.score} (${score.riskBand} risk)`;
  if (score.riskBand === "HIGH") {
    return { action: "REJECT", reason: `${summary}. Improve repayment and delivery record, then apply again.` };
  }
  if (score.riskBand === "LOW" && Number(amount) <= score.suggestedCreditLimit) {
    return { action: "APPROVE", reason: `${summary}, amount within the suggested credit limit of ${peso(score.suggestedCreditLimit)}` };
  }
  if (score.riskBand === "LOW") {
    return { action: "REVIEW", reason: `${summary}, but ${peso(amount)} is above the suggested credit limit of ${peso(score.suggestedCreditLimit)}` };
  }
  return { action: "REVIEW", reason: summary };
}
