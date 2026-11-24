# Agentic transactions: what has shipped, what is projected, and where industrial supply fits

This paper reviews where AI agents that buy and pay stand in late 2026. It covers published forecasts, what Salesforce, SAP and the payment networks have shipped or announced, and how Grainger and Fastenal already run digital reorder loops for industrial and manufacturing customers.

**White paper. Revision 1. November 24, 2026.**
**Author:** James Huckabee, Ursa Holdings

## Key takeaways

- **Forecasts are large but they are forecasts.** Gartner projects that by 2028, 90% of B2B buying will be AI agent intermediated, with over $15 trillion of B2B spend going through AI agent exchanges [1]. Gartner also projects that over 40% of agentic AI projects will be canceled by the end of 2027 [2].
- **Enterprise software has moved from announcement to general availability.** Salesforce made Agentforce generally available in October 2024 [4] and released a B2B Buyer Agent as generally available in June 2026 [6]. SAP says general availability of several Joule procurement assistants is underway in a phased approach [9].
- **Payment networks are mostly in pilots and early access.** Visa reports live agent transactions in the United States [12] and a live B2B invoice payment pilot with BILL and Billtrust [13]. Mastercard opened Early Access for Agent Pay for Machines in October 2026 [16].
- **Industrial distributors already run digital reorder loops.** Fastenal's Digital Footprint was 61.4% of sales in Q3 2026 [25]. Grainger's CEO said EDI and eProcurement are its largest order channel, "closer to 40%" [28].

## About this paper

This is a research paper, not a product pitch. Every fact and number has a numbered source. Forecasts are shown only when a named firm or company published them, and each one is labeled "Projection" with its source. The author makes no forecasts of his own. Statements about where agents could fit in industrial reorder loops are labeled "Analysis". They are the author's reading of public facts, not facts.

We use three status labels. **Shipped** means the company says the product is generally available or live. **Pilot** means the company says it is live with a limited set of participants or in early access. **Announced** means the company has described it but has not said it is generally available. All sources were accessed on November 24, 2026.

## Contents

[TOC]

## 1. Summary

An agentic transaction is a purchase or payment that a software agent starts or completes for a person or a business. The agent works within limits that the person or business sets.

Analyst firms expect this to grow fast. Gartner projects that by 2028, 90% of B2B buying will be AI agent intermediated [1]. McKinsey projects up to $1 trillion of orchestrated U.S. B2C retail revenue from agentic commerce by 2030 [3]. The same firms also flag risk. Gartner projects that over 40% of agentic AI projects will be canceled by the end of 2027, due to "escalating costs, unclear business value or inadequate risk controls" [2].

What has shipped so far is narrower than the forecasts. Salesforce and SAP have released agents that help buyers find products, build orders and process invoices [6][9]. Visa, Mastercard, Google, Stripe and Coinbase have each published a way for agents to pay. Most are in pilots, early access or open specifications [12][13][16][17][20][23].

Industrial supply is a useful test case. Fastenal and Grainger already take a large share of orders through vending machines, sensor bins, EDI, eProcurement and punchout catalogs [24][25][26][28][29]. These are digital reorder loops that exist today. That makes them a natural place to watch for agents.

## 2. Where analysts say this is headed

The forecasts below are restated as published. None is the author's.

**Exhibit 1: Published projections on agentic transactions**
| Projection | Horizon | Source |
| --- | --- | --- |
| 90% of B2B buying will be AI agent intermediated, pushing over $15 trillion of B2B spend through AI agent exchanges | By 2028 | Gartner, Oct 21, 2025 [1] |
| 33% of enterprise software applications will include agentic AI, up from less than 1% in 2024 | By 2028 | Gartner, Jun 25, 2025 [2] |
| At least 15% of day-to-day work decisions will be made autonomously through agentic AI, up from 0% in 2024 | By 2028 | Gartner, Jun 25, 2025 [2] |
| Over 40% of agentic AI projects will be canceled | By end of 2027 | Gartner, Jun 25, 2025 [2] |
| $900 billion to $1 trillion of orchestrated revenue in U.S. B2C retail from agentic commerce; $3 trillion to $5 trillion globally | By 2030 | McKinsey, Oct 17, 2025 [3] |
Source: Gartner press releases [1], [2]; McKinsey report [3]. All figures are projections. As of Nov 24, 2026.

**Projection (source: Gartner [1]).** Gartner's B2B projection is one of its top strategic predictions for 2026 and beyond. Gartner says verifiable operational data becomes a currency, and that digital trust frameworks and verifiability are prerequisites for participation [1].

**Projection (source: McKinsey [3]).** McKinsey says its figures cover goods only. They do not include services or the B2B market [3]. McKinsey bases them on U.S. Census data and forecast adoption rates [3].

**Projection (source: Gartner [2]).** Gartner says most agentic AI projects today are early experiments or proofs of concept. It says many vendors engage in "agent washing", which it describes as rebranding existing assistants, RPA tools and chatbots without real agentic features. Gartner estimates only about 130 of the thousands of agentic AI vendors are real [2].

The two Gartner views do not conflict. One describes where spending could go. The other describes how many current projects may not get there.

## 3. What enterprise software vendors have shipped

### 3.1 Salesforce

Salesforce announced the general availability of Agentforce on October 29, 2024. Its first generally available out-of-the-box agent was Agentforce Service Agent, priced from $2 per conversation at launch [4].

On October 14, 2025, Salesforce announced it would build an Instant Checkout integration with Stripe and OpenAI, guided by the Agentic Commerce Protocol (ACP), for merchants using Agentforce Commerce [5].

On June 24, 2026, Salesforce released what it called its biggest Agentforce Commerce release. It said Shopper Agent, Buyer Agent and Merchant Agent were generally available [6]. The B2B Buyer Agent works in WhatsApp and SMS. Salesforce's example is a buyer at a manufacturing distributor who texts a request to reorder fasteners "same as the March order" and gets the SKU, contract pricing and a completed order [6]. Salesforce's B2B product blog says the Buyer Agent helps customers find products, manage orders and complete purchases through conversation [7].

### 3.2 SAP

At SAP Sapphire in May 2026, SAP introduced a set of Joule Assistants for procurement and spend management. They cover category management, sourcing, supplier management, contracts, requisitions, buying, receiving, invoicing and services procurement [8]. SAP describes the Invoicing Assistant as handling invoice capture, duplicate detection and payment proposals [8]. SAP also said new Joule Agents in next-gen SAP Ariba Buying support purchasing and policy management [8].

In its Q3 2026 AI release notes, published October 26, 2026, SAP said general availability is underway in a phased approach for the Purchasing Assistant, the Procurement Contract Assistant and the Invoicing Assistant [9]. SAP also said Novartis has launched a pilot of the Sourcing Assistant [9].

**Exhibit 2: Enterprise software agents for buying, by status**
| Company | Product | Date | Status |
| --- | --- | --- | --- |
| Salesforce | Agentforce platform and Service Agent | Oct 29, 2024 | Shipped [4] |
| Salesforce | Instant Checkout integration with Stripe and OpenAI (ACP) | Oct 14, 2025 | Announced [5] |
| Salesforce | B2B Buyer Agent (WhatsApp, SMS) | Jun 24, 2026 | Shipped [6], [7] |
| SAP | Joule Assistants for procurement and spend | May 14, 2026 | Announced [8] |
| SAP | Purchasing, Procurement Contract and Invoicing Assistants | Oct 26, 2026 | Phased general availability [9] |
| SAP | Sourcing Assistant at Novartis | Oct 26, 2026 | Pilot [9] |
Source: Salesforce [4], [5], [6], [7]; SAP News Center [8], [9]. As of Nov 24, 2026.

## 4. Payment networks and open protocols

An agent that buys needs a way to pay that the merchant, the bank and the buyer can all trust. This section covers five efforts. They differ in who runs them and in what they settle.

### 4.1 Visa

Visa introduced Visa Intelligent Commerce on April 30, 2025. It is a set of APIs and a partner program for AI platforms. It replaces card details with tokenized credentials, and the consumer sets the limits [10]. On October 14, 2025, Visa introduced the Trusted Agent Protocol, a framework to help merchants verify AI agents and tell them apart from malicious bots [11].

On April 29, 2026, Visa said it had rolled out Visa Intelligent Commerce in the United States across a broad set of agents and partners, "with live transactions taking place today" [12]. Its Agentic Ready program, which lets banks test agent payments with live cards and real merchants, was live with more than 20 partners in the UK and Europe and was rolling out to 85+ partners in Asia Pacific and Latin America [12].

On October 20, 2026, Visa, BILL and Billtrust announced a live pilot in which an authorized AI agent completes approved buyer invoice payments through supplier portals [13]. The agent is registered through Visa's Trusted Agent Protocol and uses tokenized payment credentials tied to the specific invoice [13].

### 4.2 Mastercard

Mastercard announced Mastercard Agent Pay on April 29, 2025. It introduced Agentic Tokens, which build on its existing tokenization, and said agents must be registered and verified before they can pay [14]. On September 30, 2025, Mastercard said Citi and U.S. Bank cardholders were already enabled for Agent Pay transactions. It said all U.S. Mastercard cardholders would be enabled by mid-November 2025 [15].

On October 20, 2026, Mastercard opened Early Access for Agent Pay for Machines. It builds on x402 and lets an agent pay for digital services within a budget a business sets. Mastercard said this followed end-to-end pilots with Cloudflare, Ant International, AIsa, Base, BVNK, Coinbase and Hype [16].

### 4.3 Stripe and OpenAI: the Agentic Commerce Protocol

On September 29, 2025, Stripe and OpenAI launched Instant Checkout in ChatGPT and released the Agentic Commerce Protocol (ACP), an open standard they co-developed [17]. Stripe also introduced the Shared Payment Token, which lets an app start a payment without exposing the buyer's card details. Each token is scoped to one merchant and one cart total [17].

On March 24, 2026, CNBC reported that OpenAI had moved away from Instant Checkout. OpenAI said the first version "did not offer the level of flexibility that we aspire to provide" and that it would let merchants use their own checkout while it focused on product discovery [18]. Stripe now documents an Agentic Commerce Suite in which a seller shares its catalog with Stripe and Stripe manages checkout and payments when an agent sells the seller's products [19].

### 4.4 Coinbase: x402

Coinbase launched x402 on May 6, 2025. It is an open standard that uses the HTTP "402 Payment Required" status code to put stablecoin payments directly into web requests, so APIs, apps and AI agents can pay for services over HTTP [20]. In December 2025 the x402 project published a second version and said x402 had processed over 100 million payments [21]. That figure is the project's own statement.

### 4.5 Google: Agent Payments Protocol (AP2)

Google announced the Agent Payments Protocol (AP2) on September 16, 2025, with more than 60 organizations [22]. AP2 uses "mandates", which Google describes as tamper-proof, cryptographically signed records of a user's instructions [22]. On April 28, 2026, Google released AP2 v0.2, which adds "Human Not Present" payments based on pre-authorized instructions, and donated AP2 to the FIDO Alliance [23].

**Exhibit 3: Agent payment efforts, by status**
| Effort | Owner | First announced | Latest status | Sources |
| --- | --- | --- | --- | --- |
| Visa Intelligent Commerce | Visa | Apr 30, 2025 | Shipped in the U.S. (live transactions, Apr 2026); Agentic Ready pilots in other regions | [10], [12] |
| Trusted Agent Protocol | Visa | Oct 14, 2025 | Available in Visa Developer Center | [11] |
| Agent invoice payments (B2B) | Visa, BILL, Billtrust | Oct 20, 2026 | Pilot | [13] |
| Mastercard Agent Pay | Mastercard | Apr 29, 2025 | Live for Citi and U.S. Bank cardholders (Sep 2025); all U.S. cardholders by mid-Nov 2025: announced plan (Nov 2025) | [14], [15] |
| Agent Pay for Machines | Mastercard | Oct 20, 2026 | Early Access | [16] |
| Agentic Commerce Protocol | Stripe, OpenAI | Sep 29, 2025 | Open standard; ChatGPT Instant Checkout scaled back (Mar 2026) | [17], [18] |
| x402 | Coinbase; x402 project | May 6, 2025 | Open standard; V2 published Dec 2025 | [20], [21] |
| Agent Payments Protocol (AP2) | Google; being transferred to FIDO Alliance | Sep 16, 2025 | v0.2 released Apr 28, 2026 | [22], [23] |
Source: Company announcements and documentation as cited in each row. As of Nov 24, 2026.

These efforts overlap. Mastercard's machine payments build on x402 [16]. McKinsey names AP2, ACP, MCP and the Agent-to-Agent protocol as integration enablers [3]. Salesforce's ACP integration ties a CRM vendor to the Stripe and OpenAI standard [5].

## 5. Industrial supply today: Fastenal and Grainger

MRO means maintenance, repair and operating supplies, such as safety supplies, material handling, cleaning and maintenance items, metalworking and hand tools [26]. Fastenal and Grainger are U.S.-based distributors of industrial supplies [24][26]. Both already capture much of their customers' reorders through digital channels.

### 5.1 Fastenal

**Vending and bins.** Fastenal groups its point-of-use tools as Fastenal Managed Inventory (FMI): FASTStock (scanned stocking locations), FASTBin (sensor bins) and FASTVend (vending devices) [24]. Fastenal says it finished 2025 with about 124,000 FASTVend devices in the field [24]. FASTBin uses scales, infrared sensors or RFID to track stock. Scale and infrared bins notify Fastenal to replenish when stock hits a set minimum. RFID bins send a notice when an empty bin is moved to a replenishment zone [24]. FMI was 44.7% of Fastenal's 2025 sales [24].

**eBusiness and EDI.** Fastenal's eBusiness includes eProcurement, meaning integrated transactions including EDI, and eCommerce [24]. Fastenal says EDI connects its systems to customers' procurement systems, either directly into the customer's ERP or through a third-party procurement network or marketplace. These links exchange purchase orders, advance shipping notices and invoices [24].

**Digital Footprint.** Fastenal defines its Digital Footprint as FMI sales plus the part of eBusiness sales that is not FMI billing [24]. It was 61.4% of sales in 2025 [24] and 61.4% in the third quarter of 2026 [25].

**Onsites and Sites.** Starting in 2025, Fastenal reports customer "Sites" instead of public branches and Onsites. It treats Sites with $50,000 or more in monthly sales as a representation of Onsite-like customers [24]. Within North America, Fastenal says it has identified over 13,000 customer locations with the potential for its Onsite model [24].

**AI.** Fastenal says some of its mobile apps use AI to analyze customer usage data and recommend optimized parts and quantities for specific devices [24].

**Exhibit 4: Fastenal digital reorder metrics**
| Metric | 2025 | Q3 2026 | Source |
| --- | --- | --- | --- |
| Digital Footprint, % of sales | 61.4% | 61.4% | [24], [25] |
| FMI sales, % of sales | 44.7% | 44.8% | [24], [25] |
| eBusiness sales, % of sales | n/a | 28.8% | [25] |
| Weighted FASTBin/FASTVend installed (MEUs, end of period) | 136,638 | 143,878 | [24], [25] |
| FASTVend devices in the field (approx.) | 124,000 | n/a | [24] |
Source: Fastenal Form 10-K for 2025 [24] and Form 10-Q for Q3 2026 [25]. MEU is Fastenal's machine equivalent unit. "n/a" means the filing does not report the figure in the same form. As of Nov 24, 2026.

**Company estimates (source: Fastenal [24]).** Fastenal estimates the North American market could support as many as 1.7 million industrial vending units [24]. These are Fastenal's own estimates.

### 5.2 Grainger

**eProcurement.** Grainger says customers in its High-Touch Solutions segment use electronic purchasing platforms that communicate directly with Grainger's systems through eProcurement technology [26]. Grainger also accepts payments through its eProcurement technologies [26].

**KeepStock.** KeepStock is Grainger's inventory management program. Grainger describes it as onsite expertise, storage and customer tools [26]. On its February 3, 2026 earnings call, Grainger's CEO said demand for KeepStock led to new customer installations and product category expansions [28].

**Order channels.** On the same call, the CEO said: "EDI/ePro is the biggest share we have at this point, closer to 40% at this point." He added that "the vast majority of our contract customers now have a combination of ePro and KeepStock on-site" [28].

**Punchout.** Grainger offers a PunchOut catalog. Procurement platforms such as Procurify connect to it with credentials Grainger provides [29]. Coupa lists Grainger as a supplier with a punchout catalog and Coupa Pay support [30].

**AI.** Grainger's 10-K says it is increasing investment in AI, such as large language model technologies, and is working to add AI to its digital platforms and internal operations [26]. Its Q4 2025 earnings slides list "experimenting with agentic AI to streamline seller administrative tasks" and "furthering scope of agentic AI call center capabilities" among sample use cases [27].

**Exhibit 5: Where Grainger and Fastenal capture reorders today**
| Channel | Fastenal | Grainger |
| --- | --- | --- |
| Point-of-use vending or bins | FASTVend, FASTBin, FASTStock [24] | KeepStock [26] |
| EDI and eProcurement | Yes, direct to ERP or via procurement networks [24] | Yes; CEO: "closer to 40%" of order origination with EDI/ePro [28] |
| Punchout catalog | Not covered in the filings reviewed | Yes [29], [30] |
| Share of sales through digital channels | Digital Footprint 61.4% (Q3 2026) [25] | Not reported in the same form |
| Stated AI use | AI-assisted usage analysis for devices [24] | Agentic AI pilots for seller tasks and call center [27] |
Source: Fastenal [24], [25]; Grainger [26], [27], [28]; Procurify [29]; Coupa [30]. As of Nov 24, 2026.

## 6. Where agents could plug into MRO reorder loops

**Analysis.** This section is the author's reading of the facts above. It is not a forecast and it is not a statement by any company named.

A typical MRO reorder loop has five steps. Each step already has a digital signal in the programs above. That is why it is a plausible place for agents.

**Exhibit 6: MRO reorder loop steps and the agent-related tools that exist today**
| Step | What happens today | Related agent tools that exist today |
| --- | --- | --- |
| 1. Sense | A vending device, sensor bin or scan shows stock at a set minimum [24] | Fastenal AI usage analysis for devices [24] |
| 2. Order | A replenishment order goes out through EDI, eProcurement or punchout [24], [28], [29] | Salesforce B2B Buyer Agent reorders at contract pricing [6]; SAP Purchasing Assistant [9] |
| 3. Receive | Goods arrive and are matched to the order | SAP Receiving Assistant: goods receipts and service entry sheets [8], [9] |
| 4. Invoice | The supplier invoices the buyer, often by EDI [24] | SAP Invoicing Assistant: capture, duplicate detection, payment proposals [8], [9] |
| 5. Pay | The buyer pays by card, ACH, check or procurement network [13], [26], [30] | Visa, BILL and Billtrust agent invoice payment pilot [13] |
Source: As cited in each row. Column 3 lists tools that exist; it does not say any of them is used with Grainger or Fastenal. As of Nov 24, 2026.

**Analysis: three observations.**

1. The ordering signal is already machine-generated in much of this market. Fastenal's scale and infrared bins notify Fastenal when stock hits a set minimum [24]. The open question is less whether a machine can place the order, and more who checks it and under whose authority.
2. Payment is where the newest pilots sit. The Visa, BILL and Billtrust pilot targets the step where an employee logs into a supplier portal to pay an invoice [13]. Visa, Mastercard and Google between them describe their work in terms of verified agents, user-set limits and proof of the user's instructions [10][14][22].
3. Controls are the common thread. Gartner cites "inadequate risk controls" as a reason projects get canceled [2]. Mastercard says "payments aren't the hard part. Authority is." [16]. Any agent that reorders and pays for MRO supplies would need limits, an audit record and a path to a human for exceptions.

## 7. What to watch

These are dated items that public sources say are in progress. They are not predictions.

- **SAP phased rollout.** SAP says general availability of its Purchasing, Procurement Contract and Invoicing Assistants is underway in phases [9].
- **Visa Agentic Ready.** Visa said the program would roll out to 85+ partners in Asia Pacific and Latin America and to more markets during 2026 [12].
- **Mastercard Early Access.** Mastercard says its roadmap for Agent Pay for Machines will be shaped by what customers and partners need [16].
- **AP2 under FIDO.** AP2 is being transferred to the FIDO Alliance [23].
- **The Visa, BILL and Billtrust pilot.** The companies say the pilot is live and processing end-to-end transactions with participating buyers and suppliers [13].
- **The Gartner 2028 checkpoint.** Gartner's 2028 projections [1][2] give a fixed date to compare against.

## 8. Disclosure

Ursa Holdings builds Ursa Invoice, an XRP Ledger invoicing app where users bill in U.S. dollars and settle in RLUSD by default [31], and is testing Polaris One, a pre-payment invoice check that fails an invoice or sends it to a person.

This paper is for general information. It is not investment, legal, tax or financial advice. Company names and products are the property of their owners. No company named here reviewed or endorsed this paper.

## 9. References

All sources were accessed on November 24, 2026.

1. Gartner, "Gartner Unveils Top Predictions for IT Organizations and Users in 2026 and Beyond," press release, October 21, 2025. https://www.gartner.com/en/newsroom/press-releases/2025-10-21-gartner-unveils-top-predictions-for-it-organizations-and-users-in-2026-and-beyond
2. Gartner, "Gartner Predicts Over 40% of Agentic AI Projects Will Be Canceled by End of 2027," press release, June 25, 2025. https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027
3. McKinsey & Company, "The agentic commerce opportunity: How AI agents are ushering in a new era for consumers and merchants," report, October 17, 2025. https://www.mckinsey.com/capabilities/quantumblack/our-insights/the-agentic-commerce-opportunity-how-ai-agents-are-ushering-in-a-new-era-for-consumers-and-merchants
4. Salesforce, "Salesforce's Agentforce Is Here: Trusted, Autonomous AI Agents to Scale Your Workforce," press release, October 29, 2024. https://www.salesforce.com/news/press-releases/2024/10/29/agentforce-general-availability-announcement/
5. Salesforce, "Salesforce Announces Support for Agentic Commerce Protocol with Stripe," press release, October 14, 2025. https://www.salesforce.com/news/press-releases/2025/10/14/stripe-openai-agentic-commerce-protocol-announcement/
6. Salesforce, "As AI Agents Transform Commerce, Salesforce Unleashes Its Biggest Agentforce Commerce Release Yet," June 24, 2026. https://www.salesforce.com/news/stories/agentforce-commerce-announcement/
7. Salesforce, "B2B Commerce innovations: Headless flexibility and new agentic capabilities," blog, June 29, 2026. https://www.salesforce.com/blog/b2b-commerce-innovations-june-26/
8. SAP News Center, "Enabling Autonomous Spend Management with AI and Connected Processes," May 14, 2026. https://news.sap.com/2026/05/enabling-autonomous-spend-management-ai-connected-processes/
9. SAP News Center, "AI Release Highlights Q3 2026," October 26, 2026. https://news.sap.com/2026/10/ai-release-highlights-q3-2026/
10. Visa, "Find and Buy with AI: Visa Unveils New Era of Commerce," press release, April 30, 2025. https://usa.visa.com/about-visa/newsroom/press-releases.releaseId.21361.html
11. Visa, "Visa Introduces Trusted Agent Protocol: An Ecosystem-Led Framework for AI Commerce," press release, October 14, 2025. https://usa.visa.com/about-visa/newsroom/press-releases.releaseId.21716.html
12. Visa, "Visa Announces Global Expansion of Agentic Ready Program," press release, April 29, 2026. https://investor.visa.com/news/news-details/2026/Visa-Announces-Global-Expansion-of-Agentic-Ready-Program/default.aspx
13. Visa, "Visa, BILL and Billtrust Launch First Live Pilot for Trusted AI Agent Payments Between Buyer and Supplier Platforms," press release, October 20, 2026. https://usa.visa.com/about-visa/newsroom/press-releases.releaseId.22856.html
14. Mastercard, "Mastercard unveils Agent Pay, pioneering agentic payments technology to power commerce in the age of AI," press release, April 29, 2025. https://www.mastercard.com/news/press/2025/april/mastercard-unveils-agent-pay-pioneering-agentic-payments-technology-to-power-commerce-in-the-age-of-ai/
15. Mastercard, "Making agentic AI commerce a reality with embedded, trusted payments," September 30, 2025. https://www.mastercard.com/us/en/news-and-trends/stories/2025/agentic-commerce-momentum.html
16. Mastercard, "What happens when AI agents start paying each other? Watch Mastercard Agent Pay for Machines in action," October 20, 2026. https://www.mastercard.com/global/en/news-and-trends/press/2026/october/Mastercard-Agent-Pay-for-Machines-in-action.html
17. Stripe, "Stripe powers Instant Checkout in ChatGPT and releases Agentic Commerce Protocol codeveloped with OpenAI," September 29, 2025. https://stripe.com/newsroom/news/stripe-openai-instant-checkout
18. CNBC, "OpenAI revamps shopping experience in ChatGPT after struggling with Instant Checkout offering," March 24, 2026. https://www.cnbc.com/2026/03/24/openai-revamps-shopping-experience-in-chatgpt-after-instant-checkout.html
19. Stripe Documentation, "How Agentic Commerce Suite works." https://docs.stripe.com/agentic-commerce/sellers/use-cases/retail/how-it-works
20. Coinbase, "Introducing x402: a new standard for internet-native payments," May 6, 2025. https://www.coinbase.com/developer-platform/discover/launches/x402
21. x402, "Introducing x402 V2: Evolving the Standard for Internet-native Payments," December 11, 2025. https://x402.org/x402-v2-launch/
22. Google Cloud, "Announcing Agent Payments Protocol (AP2)," September 16, 2025. https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol
23. Google, "Google donates Agent Payments Protocol to FIDO Alliance," April 28, 2026. https://blog.google/products-and-platforms/platforms/google-pay/agent-payments-protocol-fido-alliance/
24. Fastenal Company, Form 10-K for the fiscal year ended December 31, 2025, filed February 5, 2026. https://www.sec.gov/Archives/edgar/data/815556/000081555626000009/fast-20251231.htm
25. Fastenal Company, Form 10-Q for the quarter ended September 30, 2026, filed October 19, 2026. https://www.sec.gov/Archives/edgar/data/815556/000081555626000049/fast-20260930.htm
26. W.W. Grainger, Inc., Form 10-K for the fiscal year ended December 31, 2025, filed February 19, 2026. https://www.sec.gov/Archives/edgar/data/277135/000027713526000011/gww-20251231.htm
27. W.W. Grainger, Inc., "Q4 2025 Earnings Call" presentation, February 3, 2026 (copy hosted by Fortune/Quartr). https://fortune.com/company-assets/803/quartr/slides-9bc83-2026-02-03-01-09-02.pdf
28. Digital Commerce 360, "Grainger expands AI in sales, marketing, and KeepStock tools," February 4, 2026. https://www.digitalcommerce360.com/2026/02/04/grainger-ai-sales-marketing-keepstock-tools/
29. Procurify Knowledge Base, "Grainger PunchOut Overview." https://success.procurify.com/en/articles/9001922-grainger-punchout-overview
30. Coupa Advantage Portal, "Grainger." https://www.coupaadvantageportal.com/suppliers/grainger
31. Ursa Invoice, home page. https://www.ursadefi.com
