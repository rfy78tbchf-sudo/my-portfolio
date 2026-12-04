# Build291 — preserve the currency of FX cash legs

The SWQA normalizer previously identified KRW FX rows by the ratio of net KRW cash to foreign currency sold. Loan repayments can consume nearly all conversion proceeds, and some KRW margin conversions report no foreign amount. Those cases failed the ratio heuristic, allowing KRW cash to be labeled as USD and mixed with foreign gross amounts.

Security-free FX cash records with explicit incoming/outgoing codes now use the original `ec_amt` KRW field and cash direction. An explicit zero remains zero; missing or malformed cash aborts the monthly bundle before storage. Unidentified legacy FX paths are unchanged. The raw conversion and repayment fields remain intact; the normalized FX cash leg is not a reconstructed conversion gross or FX P&L and never becomes an external deposit or withdrawal.

Synthetic fixed expectations reproduce the old currency error and verify a small remainder after repayment, explicit zero, margin conversions without foreign amounts, both directions, decimal precision, resync identity, and rejection before the atomic storage RPC. The test runs from the existing foreign-trade CI entry point. Trade gross/net, domestic charges, paginated history, and balance guards also pass locally.

No historical rewrite or broker refresh is requested. The existing account/external-ID uniqueness key is unchanged. Normal authorized history collection may apply the corrected parser when it revisits source rows; this release does not claim that old rows have already been corrected. Finalized monthly records and the original starting baseline remain untouched.

Whole-account A/B remains incomplete: native cash/FX anchors, ISA period evidence, source quantity conflicts and unexplained component differences still need independent evidence. Pages remains Build282; physical iPhone behavior is unverified. Monthly source-date disclosure is already implemented, while an auditable amendment mechanism still needs a separately authorized policy.
