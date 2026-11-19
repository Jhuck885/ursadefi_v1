# Bitcoin as a treasury reserve, and borrowing against it: the Ledn loan loop

This paper explains our Bitcoin treasury strategy: hold bitcoin as a treasury reserve, borrow against it, and use controls and operating discipline to limit the risks.

**White paper. Revision 9. November 18, 2026.**
**Author:** VERT

## Key takeaways

Figures use a Ledn bitcoin-backed loan as the worked example. All are illustrative.

- **Liquidation after about a 37% fall.** At Ledn's typical 50% starting LTV, a price fall of about 37% brings a loan to the 80% liquidation threshold, before interest.
- **Partial liquidation restores 65% LTV.** At the 80% threshold, Ledn's current terms sell enough collateral to bring LTV back to 65%. At the threshold, that sale is at least about 43% of the collateral (section 5.4).
- **A one-day fall of 38.8%.** Bitcoin fell 38.8% in one day on Coinbase in March 2020 (section 6). A 50% LTV loan can go from healthy to liquidation faster than a bank transfer can settle.
- **Each loop round adds debt.** A loop does not move the liquidation price if each round borrows back to the same LTV at the same price. It does raise the debt, the interest cost, and the amount of bitcoin at risk.
- **Collateral ownership moves to the lender.** Under the Ledn USD Loan Agreement, ownership of the collateral moves to the lender while the loan is open.

## About this paper

This paper explains our Bitcoin treasury strategy. It is the author's own approach: hold bitcoin as a treasury reserve, and borrow against it. The paper uses a bitcoin-backed loan from Ledn, a third-party lender, as the worked example. The paper sets out how the strategy works, the math behind it, its risks, and the controls and operating discipline it uses. It explains our approach. It does not tell the reader what to do. It discloses no holdings, and every number in the worked examples is illustrative.

The strategy is the author's. It is not an Ursa Invoice product. Ledn is not an Ursa product. Ursa Invoice is XRPL invoicing (bill in USD, settle in RLUSD) and offers no lending or treasury product.

## Contents

[TOC]

## 1. Summary

Our strategy treats bitcoin (BTC) as a treasury reserve asset. The model is public. Strategy Inc., formerly MicroStrategy, is the best-documented example. Its board adopted a Treasury Reserve Policy in September 2020 that names bitcoin as the primary treasury reserve asset [1].

To raise cash without a sale, the strategy borrows dollars against bitcoin. This paper uses Ledn's bitcoin-backed loan as the worked example. A "loan loop" goes one step further. The borrower buys more bitcoin with the loan, posts that bitcoin as more collateral, and may borrow again.

This paper explains how our strategy works: the mechanism, the loan-to-value (LTV) math, the liquidation rules, and the risks. It then sets out the controls and operating discipline that limit those risks. The main findings are:

- At Ledn's typical 50% starting LTV, a price fall of about 37% brings a loan to the 80% liquidation threshold, before interest. With one year of interest in the balance at the illustrative rate, the fall needed is about 30% (section 5).
- At the 80% threshold, Ledn's current terms sell enough collateral to bring LTV back to 65%. At the threshold, that sale is at least about 43% of the collateral (section 5.4).
- Bitcoin fell 38.8% in one day on Coinbase in March 2020 (section 6). A 50% LTV loan can go from healthy to liquidation faster than a bank transfer can settle.
- A loop does not move the liquidation price if each round borrows back to the same LTV at the same price. It does raise the debt, the interest cost, and the amount of bitcoin at risk. Re-borrowing after a price rise moves the liquidation price up (section 7).
- Under the Ledn USD Loan Agreement, ownership of the collateral moves to the lender while the loan is open. The lender may pledge it to a funding partner. The borrower holds a contractual claim to an equivalent amount of bitcoin (section 8.4).

## 2. The treasury reserve idea

### 2.1 What Strategy did

Strategy's annual report for 2025 describes the history in its own words. The company announced its first bitcoin purchase in August 2020. In September 2020 its board adopted a Treasury Reserve Policy. Under that policy, treasury reserve assets are cash in excess of working capital needs, and bitcoin, "which serves as the primary treasury reserve asset on an ongoing basis, subject to market conditions and anticipated needs of the business for Cash Assets" [1].

Strategy has funded purchases in several ways. The same report says the company bought bitcoin with cash flow from operations, sales of common stock, convertible notes, senior secured notes, "and a collateralized term loan." The report says its capital markets strategy now generally involves issuing common stock and preferred securities through at-the-market programs [1]. In a Form 8-K filed on November 16, 2026, Strategy reported aggregate holdings of 850,849 BTC as of November 15, 2026 [20]. Its website showed the same figure on November 18, 2026 [4].

### 2.2 The MacroStrategy loan: borrowing against bitcoin

The collateralized term loan is the closest public parallel to the loop in this paper. In March 2022, Strategy's wholly owned subsidiary MacroStrategy LLC borrowed $205.0 million from Silvergate Bank under a Credit and Security Agreement. The company used $190.5 million of the proceeds to buy bitcoin and $5.0 million to fund a cash reserve account that also secured the loan [2].

The filing gives the key controls:

- About 34,619 bitcoins were pledged as collateral at December 31, 2022 [2].
- The company had to keep an LTV ratio below 50% [2].
- The company held about 82,991 unencumbered bitcoins that it could pledge as more collateral [2].

On March 24, 2023, MacroStrategy prepaid Silvergate about $161.0 million "in full repayment, satisfaction, and discharge" of the loan, and the agreement was terminated [3]. The structure shows the pattern this paper examines. A holder pledges bitcoin, buys more bitcoin with the proceeds, keeps a cash reserve, and keeps unpledged bitcoin ready to post if the price falls.

### 2.3 What the issuer itself says about the risk

Strategy's own risk factors state that "the price of bitcoin has historically been, and may continue to be, highly volatile." The report adds that bitcoin traded below $65,000 and above $120,000 on Coinbase in the 12 months before the report was filed [1]. Bitcoin pays no interest or dividends. The report says the company can generate cash from its bitcoin only by selling it or by using it in other strategies, such as borrowing against it [1].

## 3. How a Ledn bitcoin-backed loan works

The facts in this section come from Ledn's help center, product page, USD Loan Agreement, and Partial Liquidation Terms, as of November 18, 2026.

### 3.1 Loan terms

**Exhibit 1: Ledn loan terms**

| Term | Ledn's published position | Source |
| --- | --- | --- |
| Typical starting LTV | 50% | [5], [6] |
| Minimum loan | $500, with at least $1,000 of BTC to apply | [5] |
| Term | 12 months, with no monthly payments | [5], [13] |
| Interest | Accrues daily. Due when the loan closes, refinances, or renews | [5] |
| Early repayment | Full or partial, at any time, with no penalty | [5], [9] §5 |
| Administration fee | 2% at origination. Does not apply to clients in Canada and the United States | [5] |
| Posted APR, loans under $250,000 | 10.99% in the page FAQ and in the page's loan calculator section. **[unconfirmed]**: the rate list under "Explore rates and terms" shows 11.49%, and the page title says "from 9.25%." See the note below | [13] |
| Lender | The public USD Loan Agreement names Ledn Cayman SEZC Inc., registered as a Virtual Asset Service Provider with the Cayman Islands Monetary Authority. Ledn's U.S. loans page says loans offered through the Ledn platform are originated by Ledn US LLC. **[unconfirmed]** which entity is the lender for a given U.S. loan. The loan's Loan Terms Disclosure Table governs | [9] §2, [13] |
| Initial custodian | BitGo Bank & Trust, National Association, holding for the lender | [9] §7(c) |

Source: Ledn Help Center [5], [6]; Ledn USD Loan Agreement [9]; Ledn product page [13]. As of Nov 18, 2026.

The APR tiers on Ledn's product page FAQ, as of November 18, 2026, are 10.99% under $250,000, 10.49% from $250,000, 9.99% from $500,000, 9.75% from $1 million, and 9.25% from $2 million [13]. The page's loan calculator section shows the same 10.99% rate under $250,000 [13]. The rate list under "Explore rates and terms," at the top of the page, shows 11.49% under $250,000, 10.99% from $250,000, 10.49% from $500,000, and 9.99% from $1 million and from $2 million [13]. The page title says "from 9.25% APR," and a footnote says rates are shown on an annual percentage yield basis [13]. **[unconfirmed]** which rate list is current. The loan offer screen governs. The worked examples use 10.99% as an illustrative rate.

### 3.2 LTV thresholds

Ledn's help center gives these thresholds [6], [7]:

**Exhibit 2: Ledn LTV thresholds**

| LTV | What happens |
| ---: | --- |
| 50% | Typical starting point |
| 65% | A loan must be below 65% to renew or refinance [10] |
| 70% | First email notification |
| 75% | Follow-up email notification |
| 80% | Automatic partial liquidation back to 65% [8] |

Source: Ledn Help Center [6], [7], [10]; Ledn Partial Liquidation Terms [8]. As of Nov 18, 2026.

Ledn calls the 70% and 75% emails "LTV notifications." They are what traditional finance calls a margin call [7]. The Loan Agreement states that a borrower is not strictly required to send more collateral after a Margin Notice [9] §8(b). The borrower who does nothing still faces liquidation at 80%.

The Loan Agreement does not print the threshold numbers in its body. They sit in a Loan Terms Disclosure Table for each loan, as "Margin Notice LTV" and "Liquidation LTV" [9] §1. **[unconfirmed]** that every loan uses 70% and 80%. Read the disclosure table for your loan.

### 3.3 How Ledn computes LTV

Ledn's formula is [6]:

```
LTV = Outstanding loan balance / (BTC collateral × adjusted BTC price)
Adjusted BTC price = market price × (1 − 0.005)
```

The adjustment is a 0.50% trade spread. Ledn applies the same spread when it sells collateral [6].

The Loan Agreement defines the Outstanding Balance as principal plus accrued interest, fees, and other amounts due [9] §4. It defines the LTV Ratio as the Outstanding Balance divided by the Collateral Market Value [9] §8(a). On that reading, accrued interest raises LTV over time even when the price is flat. **[unconfirmed]** that the dashboard LTV includes accrued interest at every moment. Section 5.3 shows both cases.

### 3.4 Partial liquidation

Ledn's Loan Partial Liquidation Terms took effect on November 5, 2026, and apply to all loans, including loans open before that date [8]. When LTV reaches or exceeds the Liquidation LTV:

1. The lender sells the minimum collateral needed to bring LTV back to 65%.
2. The loan stays open, and interest keeps accruing on the reduced principal.
3. Sale proceeds pay any administration fee first, then accrued interest, then principal.
4. The sale can repeat. The terms set no limit on the number of partial liquidations.
5. If the collateral is not worth enough to reach 65%, the lender liquidates the collateral and applies the proceeds to the balance.

Under the Loan Agreement, an LTV at or above the Liquidation LTV is an Event of Default [9] §12(a). For a company, a default may matter beyond the loan itself, for example under covenants in other agreements. Sales are automatic and cannot be reversed [7]. The lender may change, suspend, or end the partial liquidation feature at its sole discretion [8] §4. If the feature does not apply, the Loan Agreement lets the lender sell all of the collateral on an event of default [9] §13.

Ledn's product page still describes the 80% event as a sale of enough collateral to repay the loan, with any remainder returned [13]. That text conflicts with the Partial Liquidation Terms and the help center. **[unconfirmed]** which description the platform applies to a given loan. The Partial Liquidation Terms and the Loan Agreement are the governing documents.

### 3.5 Renewal at maturity

A loan can renew into a new 12-month term at currently posted rates if three conditions hold. The borrower lives in an eligible jurisdiction, LTV is below 65%, and, from January 1, 2027, all accrued interest and fees are paid [10].

If fees are unpaid or LTV is at or above 65%, Ledn first applies stablecoins in the borrower's Transaction Account to the fees. It then sells the minimum bitcoin needed to pay the rest and, if needed, to bring LTV down to 64% [10]. If a loan cannot renew and the borrower does not repay, Ledn liquidates it at 11:59 PM system time on the maturity date, with no grace period [10]. A renewed loan may carry a new rate and fee [10].

## 4. The loop, step by step

A loan loop repeats one cycle. This list describes the cycle. It is not a recommendation.

1. **Deposit.** Send bitcoin to the loan's collateral address. Collateral from an external wallet may not count as settled until the transaction has 9 blocks, its own block plus 8 after it [9] §7(a).
2. **Borrow.** Draw dollars or stablecoins at or below the planned LTV.
3. **Buy.** Buy bitcoin with the loan proceeds on a venue of your choice. Record the fill price and the amount received.
4. **Redeposit.** Post the new bitcoin to the same loan as more collateral. LTV falls, because collateral rises and debt does not.
5. **Decide.** Stop here, or borrow again against the larger collateral and return to step 3.

Each pass through step 5 adds debt. Section 7 shows the arithmetic.

## 5. LTV, margin call, and liquidation math

All examples in this section are **illustrative**. They use 1 BTC of collateral, a $100,000 entry price, a $50,000 loan, a 10.99% APR, and Ledn's 0.50% spread. None of these is a forecast or a holding.

### 5.1 Formulas

Let `B` be BTC collateral, `D` the outstanding balance, `t` a target LTV, and `s = 0.995` the spread factor.

```
Price at which LTV equals t:     P(t) = D / (B × t × s)
Price fall from entry to P(t):   1 − P(t) / entry price
Paydown to reach target t:       D − t × B × P × s
BTC to add to reach target t:    D / (t × P × s) − B
```

Without the spread and without interest, a loan that starts at 50% LTV reaches 80% after a price fall of `1 − 50/80 = 37.5%`.

### 5.2 Worked example: principal only

**Exhibit 3: BTC price at each LTV, principal only**

| LTV | BTC price at that LTV | Fall from $100,000 | Event at Ledn |
| ---: | ---: | ---: | --- |
| 50.25% | $100,000.00 | 0% | Start. The spread lifts 50% to 50.25% |
| 65% | $77,309.63 | 22.69% | Renewal limit |
| 70% | $71,787.51 | 28.21% | First notification |
| 75% | $67,001.68 | 33.00% | Second notification |
| 80% | $62,814.07 | 37.19% | Partial liquidation |

Source: Author's calculation from the illustrative inputs in section 5, using Ledn's LTV formula and thresholds [6], [7], [8]. Illustrative. Ledn terms as of Nov 18, 2026.

The liquidation price for this example is `50,000 / (1 × 0.80 × 0.995) = $62,814.07`.

### 5.3 Worked example: one year of interest in the balance

One year of simple interest at 10.99% on $50,000 is $5,495.00. Ledn accrues interest daily, so this is a planning figure. If the balance is $55,495.00:

**Exhibit 4: BTC price at each LTV, with one year of interest**

| LTV | BTC price at that LTV | Fall from $100,000 |
| ---: | ---: | ---: |
| 65% | $85,805.95 | 14.19% |
| 70% | $79,676.96 | 20.32% |
| 75% | $74,365.16 | 25.63% |
| 80% | $69,717.34 | 30.28% |

Source: Author's calculation from the illustrative inputs in section 5, at the illustrative 10.99% rate [13]. Illustrative. Ledn terms as of Nov 18, 2026.

**Exhibit 5: BTC price at each LTV threshold, with and without one year of interest (axis starts at $60,000)**

```chart
{"type": "line", "x": ["65%", "70%", "75%", "80%"], "series": [{"name": "Principal only", "values": [77309.63, 71787.51, 67001.68, 62814.07]}, {"name": "With one year of interest", "values": [85805.95, 79676.96, 74365.16, 69717.34]}], "units": "USD"}
```

Source: Exhibits 3 and 4. Author's calculation from the illustrative inputs in section 5, using Ledn's LTV formula and thresholds [6], [7], [8]. Illustrative. Ledn terms as of Nov 18, 2026.

The liquidation price moves up by about $6,900 over one year with no price change. This is why a 12-month loan needs a cash plan for interest, not only for price falls.

> This is why a 12-month loan needs a cash plan for interest, not only for price falls.

### 5.4 Worked example: the partial liquidation sale

At the 80% threshold, the bitcoin sold to restore 65% LTV is:

```
BTC sold = (D − 0.65 × B × P × s) / (0.35 × P × s)
```

At the exact threshold, `D = 0.80 × B × P × s`, so the sale is `0.15 / 0.35 = 42.86%` of the collateral. In the example:

**Exhibit 6: Partial liquidation at the 80% threshold**

| Item | Before | After |
| --- | ---: | ---: |
| BTC collateral | 1.000000 BTC | 0.571429 BTC |
| Outstanding balance | $50,000.00 | $23,214.29 |
| LTV | 80% | 65% |
| Next liquidation price | $62,814.07 | $51,036.43 |

Source: Author's calculation using Ledn's LTV formula [6] and Partial Liquidation Terms [8]. Illustrative. Ledn terms as of Nov 18, 2026.

The sale raises $26,785.71 at the adjusted price. A further fall of 18.75% from the first trigger price causes the next partial liquidation. A price that gaps through 80% leads to a larger sale, because the formula uses the price at the time of sale. The sale can also exceed 42.86% of the collateral because Loan Agreement §13(b) lets the lender deduct its expenses of converting and disposing of the collateral from the proceeds [9]. Proceeds pay any administration fee and accrued interest before principal [8] §3. If the LTV that triggers the sale is measured on principal only (section 3.3, **[unconfirmed]**), that order means a larger sale is needed to reach 65%.

### 5.5 Worked example: covering the drop

A borrower can lower LTV by paying down the balance or by adding bitcoin. The table gives the amounts for the principal-only example.

**Exhibit 7: Paydown or bitcoin needed to cover a drop**

| LTV now | BTC price | Paydown to 65% | Paydown to 50% | BTC to add for 65% | BTC to add for 50% |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 70% | $71,787.51 | $3,571.43 | $14,285.71 | 0.0769 BTC | 0.4000 BTC |
| 75% | $67,001.68 | $6,666.67 | $16,666.67 | 0.1538 BTC | 0.5000 BTC |
| 80% | $62,814.07 | $9,375.00 | $18,750.00 | 0.2308 BTC | 0.6000 BTC |

Source: Author's calculation using Ledn's LTV formula [6]. Illustrative. Ledn terms as of Nov 18, 2026.

A useful rule follows. The cash needed to go from 80% back to 50% is `0.375 × D`. In the example, that is $18,750.00 on principal alone, or $20,810.63 with one year of interest.

## 6. Historical drawdowns

The table lists every fall of 50% or more from a record closing high to a later low since January 2017. It uses Coinbase Exchange BTC-USD daily closes, by UTC day, retrieved on November 18, 2026 [19]. Strategy uses the Coinbase exchange as its principal market for bitcoin [1].

**Exhibit 8: Bitcoin falls of 50% or more since January 2017**

| Peak close | Trough close | Fall |
| --- | --- | ---: |
| Dec 16, 2017: $19,650.01 | Dec 15, 2018: $3,183.00 | 83.8% |
| Apr 13, 2021: $63,588.22 | Jul 20, 2021: $29,796.16 | 53.1% |
| Nov 8, 2021: $67,554.84 | Nov 21, 2022: $15,760.14 | 76.7% |
| Oct 6, 2025: $124,720.09 | Jun 30, 2026: $58,523.93 | 53.1% |

Source: Coinbase Exchange BTC-USD daily closes, by UTC day [19]. Data through Nov 17, 2026, retrieved Nov 18, 2026.

**Exhibit 9: Historical falls compared with the fall that reaches 80% LTV**

```chart
{"type": "bar", "x": ["Dec 2017 peak", "Apr 2021 peak", "Nov 2021 peak", "Oct 2025 peak"], "series": [{"name": "Fall from record close to later low", "values": [83.8, 53.1, 76.7, 53.1]}], "units": "%", "refLines": [{"value": 37.19, "label": "37.19%: fall that takes the principal-only example to 80% LTV"}]}
```

Source: Coinbase Exchange BTC-USD daily closes, by UTC day [19], data through Nov 17, 2026, retrieved Nov 18, 2026; Exhibit 3 (author's calculation, illustrative).

The last row is the lowest close after the October 2025 peak through November 17, 2026. That fall has not yet been followed by a new high.

Speed matters as much as depth. On March 12, 2020, the daily close fell 38.8%, from $7,938.05 to $4,857.10 [19]. That one-day fall is larger than the 37.19% that takes the principal-only example from 50.25% LTV to liquidation. Each fall of 50% or more in the table would have reached the 80% threshold for a loan started at 50% LTV. Past falls do not predict future ones.

> Speed matters as much as depth.

## 7. Loop amplification

### 7.1 Re-borrowing to the same LTV

This example ignores the spread, trading fees, and slippage. It starts with 1 BTC at $100,000. Each round borrows back to 50% LTV at an unchanged price, buys bitcoin, and redeposits it.

**Exhibit 10: Re-borrowing to 50% LTV at an unchanged price**

| Round | Collateral before borrowing | Total debt after borrowing | BTC bought | Liquidation price at 80%, right after the borrow | Interest per year at 10.99% |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.0000 BTC | $50,000 | 0.5000 | $62,500 | $5,495.00 |
| 2 | 1.5000 BTC | $75,000 | 0.2500 | $62,500 | $8,242.50 |
| 3 | 1.7500 BTC | $87,500 | 0.1250 | $62,500 | $9,616.25 |
| 4 | 1.8750 BTC | $93,750 | 0.0625 | $62,500 | $10,303.13 |

Source: Author's calculation at the illustrative 10.99% rate [13]. Illustrative. Ignores the spread, trading fees, and slippage. Ledn terms as of Nov 18, 2026.

The liquidation price column is measured right after each borrow, before the new bitcoin is redeposited. After each redeposit the liquidation price is lower. After round 4 the collateral is 1.9375 BTC, and the liquidation price is 93,750 / (0.80 × 1.9375), or about $60,484. With no limit on rounds, the totals approach `1 / (1 − t)` times the starting bitcoin, which is 2 BTC and $100,000 of debt at `t = 50%`.

Four facts follow from the table:

- Right after each borrow, the liquidation price is $62,500, because each round restores the same LTV at the same price.
- The debt nearly doubles, and so does the interest bill.
- A partial liquidation at the threshold sells at least 42.86% of a larger stack. After round 4, that is at least about 0.83 BTC rather than at least about 0.43 BTC.
- Price exposure nearly doubles. A 20% fall costs about 1.94 times what it costs the holder who did not loop.

### 7.2 Re-borrowing after a price rise

The risk grows when a borrower re-borrows after a rally. Take the position after round 1: 1.5 BTC and $50,000 of debt. The price rises to $120,000, and LTV falls to 27.8%. If the borrower borrows back to 50%, the debt becomes $90,000. The liquidation price becomes `90,000 / (0.80 × 1.5) = $75,000`. That is 25% below the original $100,000 entry, not 37.5%.

### 7.3 Interest as a hurdle

Bitcoin bought with borrowed money must rise by more than the loan's APR each year to cover interest alone. At the illustrative 10.99% rate, that hurdle is about 11% a year before trading costs. Bitcoin pays no yield to offset it [1].

## 8. Risks

### 8.1 Price drawdown

Section 6 shows falls of 53% to 84% on a closing basis since 2017. A loan at 50% LTV does not survive any of them without action.

### 8.2 Liquidation

Liquidation sells bitcoin at a low price and makes the loss permanent. Under the current terms a partial sale repeats each time LTV reaches 80% [8]. If net sale proceeds do not cover the balance, the lender may demand the deficiency from the borrower [9] §13(c). A borrower can lose all the collateral and still owe money. **[unconfirmed]** how Ledn collects a deficiency in practice.

### 8.3 Interest and renewal cost

Interest accrues daily and raises the balance. From January 1, 2027, accrued interest and fees must be paid before a loan can renew or refinance [10]. If they are unpaid, Ledn sells bitcoin to pay them [10]. A renewed loan may carry a different rate [10].

### 8.4 Counterparty and custody

The Loan Agreement sets these terms for collateral [9] §7:

- Full legal and beneficial ownership of the collateral moves to the lender while the loan is open. No one holds it as a custodial service for the borrower. §7(b)
- The borrower's claim is a contractual right to the return of an equivalent amount of bitcoin after the loan ends. §7(b)(iii)
- The collateral is held initially at BitGo Bank & Trust for the lender. The lender may change the custodian without notice. §7(c)
- The lender may pledge the collateral to a funding party, called the Pledgee, to fund loans. Apart from that use, neither the lender nor a Pledgee may lend, sell, invest, or use the collateral. §7(d)
- The lender may hold collateral in its own operational hot wallets outside the custodian. §7(e)
- After full repayment, the lender returns the collateral within 5 business days. §16
- If the lender becomes insolvent and the borrower becomes an unsecured creditor, the borrower may set off the loan balance against the return obligation. §14

Ledn's help center says collateral for Custodied Loans may be re-posted only to an institutional funding partner or a Ledn-sponsored financing vehicle, is legally ring-fenced, and cannot be lent out to generate interest [11]. Ledn stopped new Standard loans, which re-lent collateral, on July 1, 2025 [12].

The plain reading is that pledging collateral to a funding partner is permitted, and lending it out for yield is not. A statement that the collateral is never re-pledged would be wrong. The borrower also takes on the lender named in the loan's agreement, a custodian, and any funding partner as counterparties.

### 8.5 Settlement speed

Collateral and cash move at different speeds [9] §7(a), [14], [15], [16], [18]:

**Exhibit 11: Settlement speed by method**

| Method | Stated speed |
| --- | --- |
| Repay with stablecoins already in the Transaction Account | Almost instantly after confirmation |
| Repay by selling part of the collateral | Instant after authorization. Final |
| Top up with BTC already in the Transaction Account | Credited after confirmation |
| BTC deposit to the Transaction Account | 6 confirmations |
| USDC, USDT, or USAT deposit to the Transaction Account | 10 ERC-20 confirmations |
| External BTC sent to the loan collateral address | Up to 9 blocks before settled |
| USD repayment by ACH or wire | Several business days, up to five |

Source: Ledn USD Loan Agreement [9] §7(a); Ledn Help Center [14], [15], [16], [18]. As of Nov 18, 2026.

An unconfirmed top-up does not lower LTV [16]. **[unconfirmed]** whether a domestic wire posts faster than ACH. Ledn's pages group them together. Repayment by selling collateral is available only in listed U.S. states [14].

### 8.6 Loop amplification

Section 7 shows that looping raises debt, interest, and price exposure. It also raises the amount of bitcoin a single partial liquidation sells.

### 8.7 Tax

Tax treatment depends on the jurisdiction, the borrower, and the use of proceeds. Ledn's own page says borrowing is often treated differently from selling, while a liquidation or a repayment with collateral may be a disposal [13]. Each partial liquidation may therefore be a taxable sale. Interest deductibility, cost basis for bitcoin bought with loan proceeds, and the treatment of a maturity backstop sale are questions for a tax professional. A company should also confirm its accounting. Strategy reports that it measures bitcoin at fair value under ASU 2023-08, adopted on January 1, 2025 [1].

### 8.8 Regulatory and terms

Ledn loans are not available everywhere, and renewal depends on jurisdiction [10], [13]. The public USD Loan Agreement names a Cayman Islands lender [9] §2. U.S. loans may be originated by Ledn US LLC [13]. **[unconfirmed]** which entity is the lender for a given U.S. loan. The loan's Loan Terms Disclosure Table governs. Ledn can change terms. For example, Ledn's Partial Liquidation Terms took effect on November 5, 2026, and changed what happens at the 80% threshold for loans that were already open [8]. A borrower must read the current documents before each borrow and before each renewal.

## 9. Controls

The controls below are an example treasury policy. Each limit is a choice, not a Ledn rule, unless a source is given.

### 9.1 LTV limits

- **Opening limit.** Borrow no more than 50% LTV, measured with Ledn's adjusted price.
- **Hard ceiling.** Treat 65% as the ceiling for the whole position. It is Ledn's renewal limit [10] and the level that partial liquidation returns to [8].
- **Interest allowance.** Plan each limit on the balance expected at maturity, with a full year of interest, not on principal alone.

### 9.2 Cash reserve

Before any borrow, hold a reserve of at least `0.375 × expected balance at maturity`. That amount takes LTV from 80% back to 50% (section 5.5). Hold it where it moves fastest, for example as stablecoins already in the Ledn Transaction Account. Refill it after any use before the next borrow.

### 9.3 Stop rules

Stop all new borrowing if either condition is true:

1. The BTC price is 20% or more below the entry price for the current loop.
2. LTV reaches 65%.

When a stop rule trips, or at the first 70% notification, take one or more of these actions:

1. Pay down the balance with the fastest funded method.
2. Add bitcoin collateral that is already confirmed in the Transaction Account.
3. Repay in full or in part. Ledn charges no prepayment penalty [9] §5.

Resume only after the price and LTV conditions clear and the cash reserve is full again.

### 9.4 No-loop conditions

Do not start or continue a loop when any of these is true:

- A stop rule in section 9.3 is tripped.
- The cash reserve is below the level in section 9.2.
- The loan is within 30 days of maturity, and the accrued interest and fees are not yet funded.
- You have not read the current Loan Agreement, Partial Liquidation Terms, and loan offer screen.
- The loan's Margin Notice LTV and Liquidation LTV are not known from its disclosure table.
- The bitcoin to be posted is needed for operations or for another obligation.
- The organization has no written treasury policy, approved by its governing body, that permits borrowing against bitcoin.

### 9.5 Optional platform tools

Ledn's Auto Top-Up moves bitcoin from the BTC Transaction Account onto a loan at 70% LTV, aiming for 68% [17]. It works only if that account holds enough bitcoin. It is a backup, not a substitute for the cash reserve. Ledn's product page states that it "does not remove liquidation risk" [13].

## 10. Operating discipline

1. **Write the policy first.** Strategy's board adopted a written Treasury Reserve Policy [1]. A smaller organization benefits from the same step: a short written policy with LTV limits, stop rules, reserve size, and who may approve a borrow.
2. **Check the live terms before each action.** Read the loan offer screen, the Loan Agreement, and the Partial Liquidation Terms. Record the date you read them.
3. **Log every event.** For each deposit, borrow, buy, redeposit, paydown, top-up, renewal, and liquidation, record the date, BTC price, BTC amount, total collateral, total balance, and LTV. Ledn's loan Activity section can be exported as CSV or PDF [6], [7].
4. **Monitor price alerts.** Keep Ledn's LTV emails on. Also set your own price alerts at the 65% and 70% prices for the position, computed with section 5.1 on the balance including interest.
5. **Act at 70%.** Do not wait for 75%, and do not rely on a bank transfer to land before 80% (section 8.5).
6. **Rehearse.** Run a small paydown or top-up while markets are calm, so the steps are known before they are needed.
7. **Plan maturity.** Fund accrued interest and fees before maturity, and bring LTV under 65% before the renewal date [10].
8. **Review on a schedule.** Review the position, the reserve, and the policy at least monthly, and after any 10% move in the BTC price.
9. **Keep tax records.** Keep lender statements, trade confirmations, and the log for your tax professional.

## 11. Glossary

**Exhibit 12: Glossary**

| Term | Meaning |
| --- | --- |
| Adjusted BTC price | The market price less Ledn's 0.50% trade spread. Ledn uses it for LTV and for collateral sales |
| APR | Annual percentage rate |
| Auto Top-Up | An optional Ledn feature that moves BTC from the Transaction Account onto a loan at 70% LTV |
| Collateral | Bitcoin posted to secure a loan |
| Deficiency | The shortfall that remains if collateral sale proceeds do not cover the balance |
| Drawdown | A fall from a peak price to a later low |
| Loan loop | Borrowing against bitcoin, buying more bitcoin, posting it as collateral, and repeating |
| LTV | Loan-to-value. The outstanding balance divided by the collateral value |
| Margin call | A demand to add collateral or reduce a loan. Ledn calls its version an LTV notification |
| Outstanding Balance | Principal, accrued interest, fees, and other amounts due under the Loan Agreement |
| Partial liquidation | A sale of only enough collateral to bring LTV back to 65% |
| Pledgee | A funding party to which the lender may pledge collateral |
| Transaction Account | A Ledn account that holds BTC or stablecoins outside a loan |
| Treasury reserve asset | An asset an organization holds as part of its reserves |

Source: Author's definitions, drawing on Ledn's documents [6], [8], [9], [17]. As of Nov 18, 2026.

## 12. References

All sources were retrieved on November 18, 2026. Ledn help center dates are the page update dates shown on each article.

1. Strategy Inc., Form 10-K for the fiscal year ended December 31, 2025, filed February 19, 2026. https://www.sec.gov/Archives/edgar/data/1050446/000105044626000020/mstr-20251231.htm
2. MicroStrategy Incorporated, Form 10-K for the fiscal year ended December 31, 2022, filed February 16, 2023. https://www.sec.gov/Archives/edgar/data/1050446/000156459023002012/mstr-10k_20221231.htm
3. MicroStrategy Incorporated, Form 10-K for the fiscal year ended December 31, 2023, filed February 15, 2024. https://www.sec.gov/Archives/edgar/data/1050446/000095017024015847/mstr-20231231.htm
4. Strategy, company website. https://www.strategy.com/
5. Ledn Help Center, "What is a Dollar Loan?" (updated November 9, 2026). https://help.ledn.io/hc/en-us/articles/28282750963607-What-is-a-Dollar-Loan
6. Ledn Help Center, "What is Loan-To-Value (LTV) and how does it work?" (updated November 9, 2026). https://help.ledn.io/hc/en-us/articles/29452205135895-What-is-Loan-To-Value-LTV-and-how-does-it-work
7. Ledn Help Center, "What Happens If the value of your collateral significantly decreases?" (updated November 9, 2026). https://help.ledn.io/hc/en-us/articles/28302717485079-What-Happens-If-the-value-of-your-collateral-significantly-decreases
8. Ledn, "Loan Partial Liquidation Terms," effective November 5, 2026. https://www.ledn.io/legal/partial-liquidation-terms
9. Ledn, "USD Loan Agreement," document dated November 5, 2026. https://www.ledn.io/legal/usd-loan-agreement
10. Ledn Help Center, "How Do Loan Renewals and Refinancing Work?" (updated September 10, 2026). https://help.ledn.io/hc/en-us/articles/28299459023767-How-Do-Loan-Renewals-and-Refinancing-Work
11. Ledn Help Center, "What Are Custodied Loans?" (updated February 20, 2026). https://help.ledn.io/hc/en-us/articles/28283140591255-What-Are-Custodied-Loans
12. Ledn Help Center, "What Happens to My Standard Loan?" (updated May 23, 2025). https://help.ledn.io/hc/en-us/articles/32249177596951-What-Happens-to-My-Standard-Loan
13. Ledn, "Bitcoin-backed loans" product page, including its U.S. footer and rate notes. https://www.ledn.io/bitcoin-backed-loans
14. Ledn Help Center, "How Can I Repay My Loan?" (updated October 1, 2026). https://help.ledn.io/hc/en-us/articles/28298614598679-How-Can-I-Repay-My-Loan
15. Ledn Help Center, "How Do Partial Loan Repayments Work?" (updated November 9, 2026). https://help.ledn.io/hc/en-us/articles/28301567327255-How-Do-Partial-Loan-Repayments-Work
16. Ledn Help Center, "What is a Loan Top-Up?" (updated November 9, 2026). https://help.ledn.io/hc/en-us/articles/28298745559319-What-is-a-Loan-Top-Up
17. Ledn Help Center, "What is Auto Top-Up and How Does It Work?" (updated November 9, 2026). https://help.ledn.io/hc/en-us/articles/28299695292439-What-is-Auto-Top-Up-and-How-Does-It-Work
18. Ledn Help Center, "How do I deposit funds into my Transaction Account?" (updated June 18, 2026). https://help.ledn.io/hc/en-us/articles/28451182405399-How-do-I-deposit-funds-into-my-Transaction-Account
19. Coinbase Exchange public API, BTC-USD daily candles, January 1, 2017, to November 17, 2026. https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400
20. Strategy Inc., Form 8-K filed November 16, 2026, Item 8.01, "BTC Update." https://www.sec.gov/Archives/edgar/data/1050446/000119312526462151/mstr-20261116.htm

## 13. Disclaimer

This paper is not financial advice, and it is not tax or legal advice. It explains the author's own strategy for general education. It is not an offer, a solicitation, or a recommendation to buy bitcoin, to borrow, or to use any lender. The author is not a licensed financial advisor, tax advisor, or attorney. Every number in the worked examples is illustrative. Lender rates, fees, and thresholds change. The figures quoted from Ledn are as of November 18, 2026, and Ledn's live terms and each loan's own agreement govern. Bitcoin is volatile, and a loan secured by bitcoin can lose part or all of its collateral. Get advice from qualified professionals before you act.

---

*Published by Ursa Holdings. Ursa Invoice is a separate product and offers no lending or treasury product.*
