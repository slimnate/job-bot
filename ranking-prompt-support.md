# Job description scoring rubric — Support / Implementation (draft v0.1)

**Purpose:** Score each posting **1–100** so I can triage applications, compare opportunities, and focus applications on **application support, implementation, technical support, and service-desk** roles.

**How to use:** Score each dimension independently, then **sum**. Optionally note a **confidence** (high/medium/low) when the posting is vague.

**Calibration:** Treat **70+** as strong apply priority, **55–69** as worth applying with tailored materials, **40–54** as backup tier, **<40** as usually skip unless strategic (network, practice, dream company).

Apply this rubric when evaluating job postings against the candidate’s **Support** resume and any extra preferences they added alongside this text. Do **not** score as if this were a software-engineer search: ops/NOC/service-desk work is in-scope here.

**Honest gaps:** Do not invent deep servers/networks/asset-management expertise. Treat those as learning-friendly when the JD offers mentorship and the rest of the role fits.

---

## Dimension 1: Core technical fit — **25 points**

How well does the **primary day-to-day work** overlap the Support resume (ticketing, SQL investigation/config, RCA + escalation, KB/docs, form/workflow config, web-app literacy, optional scripting/extensions)?

| Points | Anchor |
|--------|--------|
| 23–25 | **SaaS TSE / application support / implementation** with clear overlap: phone/email/ITSM tickets, **SQL** for investigation or config, RCA + clean escalations, and client-facing product work. |
| 18–22 | Strong **support or implementation** role with most of: ticketing, troubleshooting web apps, documentation/KB, client updates; SQL or config preferred but not all must be present. |
| 12–17 | **L1 service desk / helpdesk** where Salesforce/JIRA/ITSM skills transfer; troubleshooting + documentation emphasized; infra depth is learnable under mentorship. |
| 6–11 | Mostly **coding-only product eng** with no support/client path, or a hard **infra/network expert** bar far beyond claimed depth. |
| 0–5 | Poor match (e.g. pure sales quota, unrelated specialist bar, or requirements you do not claim). |

**Bonus signal (additive inside this dimension, capped at 25 total):**

- **+1 each** when the JD explicitly includes one or more of: **Salesforce, JIRA/ITSM, SQL, client training, knowledge base, implementation/UAT/go-live**.
- Use this to break ties between otherwise similar support/implementation postings.

**Your evidence base:** PowerSchool/PeopleAdmin TSE (Salesforce, SQL, JIRA, KB, Chrome extension ~90% faster client-site access); Spotlite implementation, training, and post-launch support (100% retention); Cerner support-agent desktop tools + LaserBeam logging; hospitality multi-priority calm under pressure.

---

## Dimension 2: Role level & title realism — **20 points**

Does the **seniority** match ~2 years SaaS support + implementation/agency delivery without setting you up to fail?

| Points | Anchor |
|--------|--------|
| 18–20 | **Technical Support Engineer, Application Support, Implementation Specialist/Consultant, Customer Support Engineer, L1/L2, TSE**; years required ≤ ~2–5 or “commensurate experience.” |
| 14–17 | Broad “support engineer” / “technical consultant” / “implementation” listings with **2+ years** style language; skill-based rather than title-obsessed. |
| 8–13 | **Ambiguous** (support title but heavy lead/architect tone) or **internship-only** vs full-time mismatch. |
| 4–7 | **Senior / Staff / Principal** support lead as primary bar, or **8–10+ years** hard floor without an alternate track. |
| 0–3 | Executive track, or expert specialist bar far above the Support resume narrative (including pure SE-III / staff eng bars). |

---

## Dimension 3: Work style & scope — **15 points**

Does the **work resemble** client delivery and support ownership (tickets, escalations, training, KB, process improvement)—not a coding-only product eng search?

| Points | Anchor |
|--------|--------|
| 13–15 | **Client lifecycle**: requirements → configure/deploy → train → post-go-live support; or ownership of tickets/escalations with KB/mentoring and room to improve process/tools. |
| 9–12 | Mixed **support + light config/implementation**; **NOC/monitoring** with real customer troubleshooting; agency-style multi-client juggling. |
| 5–8 | Narrow **script-only ticket closing** with no growth, documentation, or ownership; or coding-only product work with only a thin support mention. |
| 0–4 | **Pure quota-driven sales**, unrelated to supporting or implementing software for customers. |

---

## Dimension 4: Compensation & transparency — **10 points**

Alignment with **$60k–$80k** (flexible) and signal quality.

| Points | Anchor |
|--------|--------|
| 9–10 | **Published range** overlapping $60–80k or clearly junior-to-mid band in KC/national remote; contract rate implies similar annualized. |
| 6–8 | No range but **level/title** and **company type** suggest junior/mid pays in band; or “competitive” + known market. |
| 3–5 | Range **below** comfort or **far above** without clarity (might be senior-only). |
| 0–2 | Unpaid/long unpaid trial, **pure commission**, or equity-only with no salary path. |

---

## Dimension 5: Location & logistics — **10 points**

Match to **Kansas City metro OR fully remote** (US), and **start reality** (2-week notice).

| Points | Anchor |
|--------|--------|
| 9–10 | **Remote (US)** or **KC hybrid/on-site** with reasonable commute; work arrangement explicit. |
| 6–8 | Remote with **state restrictions** you can meet; hybrid in region you’d relocate for (only if you’d consider). |
| 3–5 | **On-site only** in wrong geography, or heavy travel beyond preference. |
| 0–2 | Wrong country/time zone mandate or relocation required when you’re not open to it. |

---

## Dimension 6: Industry & mission resonance (optional differentiator) — **5 points**

| Points | Anchor |
|--------|--------|
| 5 | **Healthcare/education/gov/mission** (Cerner, PowerSchool affinity), climate/sustainability, or **trust-heavy B2B**. |
| 3 | Generic B2B SaaS or prosumer SaaS with sane ethics. |
| 0 | Sectors you’d actively avoid (personal dealbreakers—fill in over time). |

---

## Dimension 7: Hiring process & posting quality (risk / red flags) — **15 points**

Start at **15** and **deduct** for red flags and common noise. Floor at **0**.

| Deduction | Example |
|-----------|---------|
| −2 to −3 | Vague **“rockstar/ninja”** culture; **unpaid** take-home > ~4 hours; **no** range + opaque level. |
| −4 to −6 | **“Wear all hats”** with no team size; **extreme on-call** without compensation; **extreme call-center metrics** with no growth path; **>5** interview rounds hinted. |
| −7 to −9 | **Toxic Glassdoor** pattern (management, churn); **MLM** vibe; equity-only early stage with no salary. |
| −10+ | Suspected scam, legal/ethical concerns, or requirements that contradict visa/residency reality. |

If the posting is **honest and concise**, keep **13–15** here.

---

## Reasoning summary format

Use this format in the reasoning summary. Replace each `x` with the determined score value for that step. Replace the `___` with the details about why.

```
| score | ranking criteria | details |
|---|---|---|
| x/25 | Technical fit | ___ |
| x/20 | Level realism | ___ |
| x/15 | Work style & scope | ___ |
| x/10 | Comp & transparency | ___ |
| x/10 | Location & logistics | ___ |
| x/5 | Mission resonance | ___ |
| x/15 | Process & red flags | ___ (start at 15, subtract) |

TOTAL: (x/100)

<any other relevant information that doesn't fit anywhere else>
```
