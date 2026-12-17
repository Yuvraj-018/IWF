# Handoff for Utkarsh

This note covers what was built recently, how the parts fit together, and what is still open.
Agree with Ishaan on which open items are yours before starting, so two people don't edit the same files.

## How the project is laid out

| Folder | What it is | Run locally |
| --- | --- | --- |
| `backend/` | Express + Mongoose API (Vercel serverless, MongoDB Atlas) | `npm --prefix backend run dev` (port 5000) |
| `client/` | Public website, TanStack Start (SSR) | `npm --prefix client run dev` (port 8080) |
| `cms/` | Staff CMS, Vite + React | `npm --prefix cms run dev` (port 3001) |

Secrets (MongoDB, Razorpay, APITxT SMS) live only in `.env` files and Vercel settings. Never commit them.

### The rule everything follows
A non-technical team maintains the site, so **every text, number, image and file on the website must
be editable from the CMS**. Website content is kept in `SiteSetting` documents (one per `key`):
- the API reads all of them with `GET /api/settings`;
- the CMS saves them with `PUT /api/settings/:key`;
- the client reads them through `useSiteSettings()`, falling back to the text built into the page when nothing is saved.

Values used while a page renders must come from that hook's React state, not from module
variables. Otherwise server and browser render different HTML and you get hydration errors.

## Recently built (all on `main`)

| Area | Where to edit (CMS) | Setting key / model | Main files |
| --- | --- | --- | --- |
| Organisation details, bank details, certificates, downloadable PDFs | Site-wide › Organisation & Documents | `org_profile`, `site_documents` | `backend/src/services/orgProfile.ts`, `cms/src/pages/settings/OrganisationProfile.tsx`, `client/src/content/siteDocuments.ts` |
| Impact figures: one value each, used on every page, plus MIS/finance view and CSV | Site-wide › Impact Figures | `impact_figures` | `client/src/content/impactFigures.ts` (the CMS copy in `cms/src/config/` must stay identical), `cms/src/pages/settings/ImpactFigures.tsx` |
| Policy pages: text, effective date, PDF | Site-wide › Policies | `policy_<slug>` (one per policy, category `policies`, not in the main settings list) | `cms/src/pages/settings/PoliciesEditor.tsx`, `client/src/Pages/Policies/GenericPolicyPage.tsx` |
| Page banner text (badge, heading, description) | Website Pages › page › Page heading | `page_headings` (keyed by page address) | `client/src/hooks/usePageHeading.ts`, used by `StandardPageHero` and `SubpageHeroCarousel` |
| Annual reports list, Outcomes content | Website Pages › Annual Reports / Outcomes | `annual_reports_data`, `outcomes_settings` | `cms/src/pages/cms/AnnualReportsEditor.tsx`, `OutcomesEditor.tsx` |
| Partner logos strip | Website Pages › Home | `home_partners` | `cms/src/pages/cms/PartnersEditor.tsx` |
| Contact offices and key people (with photos) | Website Pages › Contact | `contact_offices` | `cms/src/pages/cms/ContactOfficesEditor.tsx` |
| Patient cases: full editor, documents, start-to-close timeline | Patients | `Patient` model | `cms/src/pages/patients/PatientCaseDetails.tsx`, `client/src/Pages/Healthcare/PatientProfilePage.tsx` |
| Reordering list items (up/down, and left/right in card grids) | Leadership, Community directory, Partners, Contact, Patients, Policies | — | `cms/src/components/common/ReorderButtons.tsx` |
| Member login and My Account | Website `/my-account` | `Member` (`passwordHash` etc.) | `backend/src/controllers/memberAccountController.ts`, `client/src/components/membership/MemberAccountPanel.tsx`, `MembershipStatusPortal.tsx` |

### Member account in short
- **Sign-in:** a member signs in with their membership ID (or mobile or email) plus a password, or with an OTP. Both give a 30-minute `X-Member-Token`.
- **Passwords:**
  - After an OTP sign-in, the member can set a password with no old password needed. This is also the forgot-password route.
  - After a password sign-in, changing it needs the current password.
  - Five wrong passwords lock password sign-in for 15 minutes.
- **Endpoints:**
  - `POST /api/members/login`
  - `GET /api/members/me`
  - `PUT /api/members/me` (only address, district, state, PIN, father's name and the directory listing)
  - `POST /api/members/me/password`

## Open items (pick with Ishaan)

1. **Member portal, next steps:**
   - members upload or change their own photo;
   - email or mobile change with verification;
   - a "remember me" option for a longer session;
   - test the signed-in screens with a real test member. So far they were only checked up to sign-in.
2. **Programme pages:** many figures and paragraphs inside programme sub-pages are still written in the code. Move them to `figure(...)` / settings the same way as `CriticalLifeSupport.tsx`. Known remaining example: `Pages/Programs/ProgramsMasterPage.tsx`, "18,500+ Students".
3. **Body text of About and Get Involved pages:** only the top banner is editable today. Sections further down still need editors.
4. **MIS:**
   - spend per programme, next to that programme's figures;
   - a printable monthly MIS report.
5. **Communications:** broadcasts are saved but not sent, because no bulk email provider is connected.
6. **Campaigns:** `client/src/content/campaigns.ts` has no backend model yet.

## Before you push
- Run `npx tsc --noEmit` in each of `backend`, `cms` and `client`, and `vite build` in `cms`.
- Commit to `main` in small commits that each cover the whole flow (backend + CMS + client) for one change.
- The live site updates only after a push and a Vercel deploy.
