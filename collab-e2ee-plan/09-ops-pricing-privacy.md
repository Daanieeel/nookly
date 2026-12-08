# Operations, pricing and privacy

Bucket and backup facts, quota, beta pricing, the Stripe design idea and the privacy text outline. Read for hosting, storage cost, billing or legal text. Pricing here is beta pricing, not final.

## Approved: expire old bucket versions after 28 days (no code change yet)

Approved by the owner on 2026-12-08, not built. Nothing in `infrastructure/` or any other code changes until the owner says so.

- What: the Scaleway bucket `nookly-files` stays versioned (the server relies on that to recover a deleted or overwritten object). A lifecycle rule permanently deletes non current versions 28 days after they became non current. Current files, the bucket and recovery inside the 28 days are untouched.
- Why: once v1 is cleared the old plaintext files must really disappear and not live on as hidden old versions, and the bucket must stop growing with every delete. 28 days matches the `reclaim` window.
- How, when it is time: a lifecycle rule block next to the existing `abort-incomplete-uploads` rule in `infrastructure/main.tf`, as a pull request. A merge to `main` that changes `infrastructure/` applies it (when `DEPLOY_ENABLED` is true), so the merge is the moment it takes effect. It is applied before P2 and before `ops:clear-v1`.

## Backups (Heroku essential-0)

**Backups (Heroku `essential-0`, app `nookly-sync`)**: scheduled daily at 02:00 Europe/Berlin; the list shows about 8 daily backups and 4 manual ones (b005, b007, b008, b012, 22 to 26 November 2026) that stay until someone deletes them. Plan consequences: "v1 deleted" is honest only after the daily backups aged out (about 8 days here, shorter than the 30 days the plan assumed) AND the manual backups were deleted by hand; `ops:clear-v1` must list the manual backups and ask for their deletion. Before the migration, take one manual backup on purpose and delete it when v1 is cleared. No PITR on `essential-0`.

## Scaleway bucket

**Scaleway bucket**: `nookly-files` is versioned (`infrastructure/main.tf`) with a lifecycle rule only for incomplete uploads. Old versions are never expired (they go only with account deletion). With random blob ids an overwrite never happens, but a deleted v1 blob stays recoverable forever. P2 adds a Terraform lifecycle rule that expires non current versions after 28 days (matches the retention in the plan); `ops:clear-v1` must delete versions too, not just the current object. Needs the infrastructure workflow (`DEPLOY_ENABLED`) and the owner's approval before it runs.

## Quota

**Quota**: the server has no quota system today (nothing in `apps/server/src`). Decision: a simple quota arrives with release B (a fixed limit per account, the Space owner's account carries the Space, an overshoot holds uploads and never discards, text records stay acceptable up to 110 percent). Before B the server only counts ciphertext bytes per dataset and account and limits abuse (sizes, rates). All quota rules in the plan above are therefore "from B on". Numbers (default size, any paid plan) are still to be chosen.

- Quota: blobs are rejected beyond the owner's quota, the upload stays held on the device (never discarded), the Space shows "storage full". Text records stay acceptable up to 110 percent so text work never stops because of a file. Delete and shrink always work, nothing is removed automatically. The server answers `quota-exceeded` per change, the client holds it like other held changes.

## Pricing (decided 2026-12-08)

The slide is [`pricing/beta-pricing-slide.png`](../docs/development/pricing/beta-pricing-slide.png). Everything here is beta pricing, not final, and the owner expects to raise it if Nookly does well.

- **Model**: Free plan with 2 GB. A paid account pays a base price plus a storage class for files. Storage classes can be combined freely with the base price.
- **Base price**: 1.99 EUR per month (no VAT is charged, see VAT below), includes 10 GB of files, sync, encryption and collaboration.
- **Storage class surcharge per month**: 50 GB +0.99, 100 GB +1.49, 200 GB +2.99, 500 GB +7.49, 1 TB +14.99, 2 TB +29.99, 4 TB +59.99, 8 TB +119.99 EUR. Example: 200 GB is 4.98 EUR in total.
- **Entities (notes, tasks and so on) are not sold**: Free 100 MB, every paid account 500 MB, text stays acceptable up to 110 percent of the quota (see Quota above). Files are by far the largest part, the real heaviest account has 0.91 GB of files and 15 MB of records.
- **Beta customers keep their price**, without any big promise: no public commitment, no wording that guarantees it for life. The decision can be revisited.
- **Today's users**: billing does not start yet ("the real pricing model stays out for now"). Every existing account simply gets the 50 GB storage class limit, unbilled. The heaviest real account (0.91 GB) fits. An account above its limit is never cut off or deleted, uploads are held (see Quota).
- **Payment provider**: Stripe.
- **VAT**: the owner is a small business under the German small business regulation (turnover under 20,000 EUR a year) and charges no VAT, so the price shown is what the customer pays. Supplier VAT (Scaleway, Heroku, Stripe fees) then is a real cost. The margins below stay about the same, because no customer VAT comes out of the price while supplier VAT of roughly 20 percent is added to the cost. If turnover passes the limit (to check with a tax advisor, the limit may be 25,000 EUR), the prices must be recalculated with VAT. The slide's footnote follows this.
- **Cost basis**: Scaleway Multi-AZ at 0.0146 EUR per GB per month net, factor 1.3 for old versions (the 28 day lifecycle rule, see open decisions), database 0.20 EUR per GB per month after the move. At 40 percent utilization the margin after payment fees, storage and database (before fixed costs) is about 69 percent at 50 GB, 53 percent at 200 GB and 39 percent at 2 TB. A full 1 TB class and above loses money, so large classes need a fair use rule or a higher price (open).
- **Hosting**: the database stays on Heroku until Nookly v4, when the public beta starts, then it moves. Object storage stays on Scaleway; a cheaper provider (Hetzner has a 6.49 EUR net minimum per month and is cheaper only above about 450 GB) is revisited when volume justifies it. Heroku Essential-0 has a 1 GB limit (warning at 90 percent): check the database size once the encrypted records exist (P5).
- **Market position**: iCloud+, Google One and Dropbox are cheaper from 1 TB on (their 2 TB is 9.99 EUR), note apps (Notion, Capacities) charge about 10 USD per seat for "unlimited" storage with a file size limit, Anytype and Obsidian Sync are the encrypted peers.
- **Idea, not decided and not to be built yet**: fixed prices for every class up to 2 TB, and usage based pricing above that (billed on stored ciphertext bytes, which the server can count despite E2EE, for example through Stripe usage based billing). It would follow the cost of big accounts instead of guessing the utilization, at the price of an unpredictable bill and metering work.
- **Not decided, the owner looks at pricing again later**: fair use or price for large classes, annual billing, the build time of the Stripe integration (the quota arrives with release B).

## Stripe billing design (future idea, not built, owner decides later)

Pricing in three parts, all in one Stripe subscription with several items:

1. Base price: a flat recurring price.
2. Storage class (50 GB to 2 TB): one flat recurring price per class. A class change swaps the item, Stripe prorates.
3. Usage class (above 2 TB, and optionally a class where even the first 2 TB are billed by usage): a metered price. A usage class is just a class with another price model.

What would have to be built by us, in the server (no Stripe feature replaces it):

- The class and plan on the account (the server has no quota system today, the quota arrives with release B).
- A webhook that turns payment, class change and cancellation into the account's limit.
- A daily job that counts stored ciphertext bytes per owner account (possible despite E2EE, sizes are visible to the server) and reports them to a Stripe meter. Storage is a stock, not an event: use the meter formula `last` (available since API version 2025-03-31, needs a new meter) or a daily average.
- Rules that never lose data: a failed payment or a downgrade below the stored size holds uploads and shows a notice, nothing is deleted.
- Beta customers keep their price by keeping the old Stripe price on their subscription.
- Rough effort: one to two weeks backend plus the settings UI (the assistant's guess).

Not known and to check before building: Stripe's fees for Billing and usage based billing (not found in the research), whether Stripe's own docs now recommend Metronome over plain meters for new usage integrations (their recording usage page says so, plain meters are probably enough here), and whether the Stripe customer portal handles switching between the classes or the app needs its own dialog. Sources: docs.stripe.com/billing/subscriptions/usage-based (meters configure, recording usage) and the "flat fee and overages" use case.

## Privacy text (to be written, not now)

The privacy policy is drafted by the assistant first and then corrected and extended by the owner. It is written as optimal and complete as possible, and reviewed by a lawyer (this includes the 28 day retention). It is not written now. It must cover at least:

- Who is responsible, contact, data protection officer if required.
- What is processed: account data (email, login, 2FA, passkeys), devices, sessions, dataset membership and roles, ciphertext records and files, sizes, timestamps, the coarse change class, push tokens, payment data (held by Stripe).
- What the server cannot read: content. Said without overclaiming: metadata is visible, public link copies are plaintext on purpose, a lost recovery key means lost data.
- Sub-processors and places: Heroku (app and database), Scaleway (files), Cloudflare (DNS), Resend (mail), Stripe (payments), Apple and Google push.
- Retention: deleted data stays for 28 days (reclaim), daily backups age out after about 8 days, manual backups are deleted, account deletion path.
- Rights (access, export, deletion, objection) and how to use them, including that an export is the user's own decrypted copy.
- Handing data to authorities: only ciphertext and metadata exist.
- Abuse handling when the operator cannot read content (reports, public links), children, changes of the policy, cookies on the website.
