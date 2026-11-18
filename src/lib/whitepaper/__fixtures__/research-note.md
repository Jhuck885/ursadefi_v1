# Bitcoin as a treasury reserve: research-note fixture

**White paper. Revision 6. November 18, 2026.**
**Author:** VERT

## Key takeaways

- **A 37% fall liquidates.** At a typical 50% starting LTV, a price fall of about 37% brings a loan to the 80% liquidation threshold, before interest.
- **One-day drops can outrun transfers.** Bitcoin fell 38.8% in one day on Coinbase in March 2020.
- **A loop raises the amount at risk.** Re-borrowing to the same LTV does not move the liquidation price, but it does raise the debt and the bitcoin posted.

## Contents

[TOC]

## 1. Summary

This fixture exists only to exercise the research-note layout. At a typical 50% starting LTV, a price fall of about 37% brings a loan to the 80% liquidation threshold, before interest. Bitcoin fell 38.8% in one day on Coinbase in March 2020. Peak-to-trough falls in the worked sample are 83.8%, 53.1%, 76.7% and 53.1%.

> At a typical 50% starting LTV, a price fall of about 37% brings a loan to the 80% liquidation threshold, before interest.

**Exhibit 1: Ledn loan terms**
| Term | Ledn's published position | Source |
| --- | --- | --- |
| Typical starting LTV | 50% | [5] |
| Minimum loan | $500 | [5] |
| Interest | Accrues daily | [5] |
Source: Ledn product page [5]. As of Nov 18, 2026.

## 2. Drawdowns

The worked sample uses four peak-to-trough falls: 83.8%, 53.1%, 76.7% and 53.1%.

**Exhibit 2: Peak-to-trough falls, four episodes**
| Episode | Peak close | Trough close | Fall | Days | Notes |
| --- | --- | --- | --- | --- | --- |
| 2017–2018 | $19,650.01 | $3,183.00 | 83.8% | 364 | Full cycle |
| 2021 mid | $63,588.22 | $29,796.16 | 53.1% | 98 | Mid-year |
| 2021–2022 | $67,554.84 | $15,760.14 | 76.7% | 378 | Bear market |
| 2025–2026 | $124,720.09 | $58,523.93 | 53.1% | 267 | Latest |
Source: Coinbase Exchange daily candles [19]. As of Nov 18, 2026.

**Exhibit 3: Peak-to-trough falls**
```chart
{"type":"bar","units":"%","x":["2018","2021","2022","2026"],"series":[{"name":"Peak-to-trough fall","values":[83.8,53.1,76.7,53.1]}]}
```
Source: Coinbase Exchange daily candles [19]. As of Nov 18, 2026.

## 13. Disclaimer

This paper is not financial advice, and it is not tax or legal advice. It explains the author's own strategy for general education.
