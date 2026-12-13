# @handijitcom/domain-customer-approval

> Formerly `@handijit/domain-customer-approval` 0.1.0 (unpublished); see [Migrating](#migrating-from-handijitdomain-customer-approval).

[![npm version](https://img.shields.io/npm/v/@handijitcom/domain-customer-approval.svg)](https://www.npmjs.com/package/@handijitcom/domain-customer-approval)
[![npm downloads](https://img.shields.io/npm/dm/@handijitcom/domain-customer-approval.svg)](https://www.npmjs.com/package/@handijitcom/domain-customer-approval)
[![license](https://img.shields.io/npm/l/@handijitcom/domain-customer-approval.svg)](./LICENSE)

The customer's approval for Han Dijit's offline desktop programs: a request for listed lines and
their amount, sent through an outbound port with a **one-time six-digit code** valid for
**72 hours** and locked after **five wrong codes**, or taken **without a code** by phone, in
person or by e-mail with the responder's name written down; the answer **line by line**
(approved, rejected, partly approved, deferred) with the reply channel, the responder, the
instant and the user who recorded it, **evidence** attached, all in append-only **ledger tables**
that sync and archive, with **audit events** in the data journal.

The service and work order engine's `approval` module (approval request, six-digit code, approval
queue, per-line result) is built on it. The users' internal approval chain is a different model
and not here.

- **Offline.** No network call. The request's message leaves through an injected port
  (`ApprovalSender`) that the engine binds to the message add-on (`connect-messaging`); the
  package never depends on a message package. Without the add-on the code is returned once for
  the program to show or print.
- **On the data contract.** Seven ledger tables declared with `@handijitcom/data`'s `defineTable`,
  migrated in one step with `migrateModule`, written only through data's record store (UUIDv7 ids,
  common columns, the journal); amounts in kuruş (`Kurus`), instants in ISO 8601 UTC.
- **Immutable.** Rows are only added. An answer is written once; a second answer, a change or a
  removal is refused. A new code or another channel is a new request that supersedes the old one.
- **Three entries by environment**: pure (`.`: types, rules, texts, the refusal; loads
  anywhere), `./sqlite` (tables, migration, service; the data process) and `./testing` (a fake
  port, a request input, an event log). No React: the engine builds the queue screen.
- **Peers only**: `@handijitcom/data`, `@handijitcom/decimal`, `@handijitcom/tr`.
- **61 tests, 100 % coverage** of statements, branches, functions and lines, on real SQLite,
  with a sync round trip between two files; the packed tarball installed and run in a clean
  project (ES modules and CommonJS).

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [When to use it](#when-to-use-it)
- [The rules](#the-rules)
- [API reference](#api-reference)
- [Events and the journal](#events-and-the-journal)
- [Tables](#tables)
- [Evidence files](#evidence-files)
- [Security notes](#security-notes)
- [Migrating from @handijit/domain-customer-approval](#migrating-from-handijitdomain-customer-approval)
- [Bundle size](#bundle-size)
- [TypeScript](#typescript)
- [Contributing](#contributing)
- [Releasing](#releasing)
- [License](#license)

## Requirements

| Entry                                           | Runs in                                 | Needs                                                                               |
| ----------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------- |
| `@handijitcom/domain-customer-approval`         | anywhere (main, data process, renderer) | `@handijitcom/data` ^2.0.0, `@handijitcom/decimal` ^1.0.0, `@handijitcom/tr` ^1.1.0 |
| `@handijitcom/domain-customer-approval/sqlite`  | the process that owns the database      | the above; a data context (`createDataContext`) over the program's connection       |
| `@handijitcom/domain-customer-approval/testing` | a test runner                           | the above                                                                           |

Node.js 24 or later (`node:sqlite`, the platform's `crypto.getRandomValues`), or Electron's
utility process.

## Installation

```sh
npm install @handijitcom/domain-customer-approval @handijitcom/data @handijitcom/decimal @handijitcom/tr
```

## Quick start

Migrate after `@handijitcom/data`'s own tables, in the program's migration chain:

```ts
import { migrateDataTables } from "@handijitcom/data/sqlite";
import { migrateCustomerApprovalSchema } from "@handijitcom/domain-customer-approval/sqlite";

migrateDataTables(db);
migrateCustomerApprovalSchema(db); // { from: 0, to: 1 }, then { from: 1, to: 1 }
```

For an engine's migration chain, `CUSTOMER_APPROVAL_MODULE` (same entry) declares the module as
`@handijitcom/engine-kit`'s `defineEngineModule` takes it: `customerapproval`, layer `domain`, its
tables and steps, nothing before it but `data` and `enginekit`.

Bind the outbound port to the message add-on's outbox in the data process, so the request and
its message are written in one transaction:

```ts
import { createDataContext } from "@handijitcom/data/sqlite";
import { createCustomerApprovalService } from "@handijitcom/domain-customer-approval/sqlite";

const approvals = createCustomerApprovalService(
  createDataContext(db, { actor }),
  {
    sender: {
      // ApprovalMessage is a structural subset of the message add-on's submit input.
      send: (message) => {
        const result = outbox.store.submit(message);
        return result.status === "queued"
          ? { status: "queued" }
          : { status: "failed", reason: result.reason };
      },
    },
    onEvent: events.emit, // @handijitcom/engine-kit's bus: the work order follows in the same transaction
  }
);
```

Ask, then record the answer:

```ts
const { request, code, delivery } = approvals.request({
  subject: { type: "workorder.work_order", id: workOrder.id },
  party: { type: "party.account", id: customer.id },
  mode: "code",
  channel: "sms",
  recipient: "0532 123 45 67",
  lines: [
    {
      lineType: "workorder.line",
      lineId: a.id,
      label: "Ön fren balatası",
      amount: 125_000,
    },
    {
      lineType: "workorder.line",
      lineId: b.id,
      label: "Fren hidroliği",
      amount: 75_000,
    },
  ],
  attachments: [
    { ref: photo.ref, name: "balata.jpg", contentType: "image/jpeg" },
  ],
});
// code: "004213", sent in the message, never stored (only its salted hash)
// delivery: { status: "queued" } (or a promise from an asynchronous port)

const outcome = approvals.recordCoded(request.id, {
  code: "004 213", // what the customer wrote or said; spaces, dashes and dots are ignored
  replyChannel: "sms",
  responderName: "Ayşe Yılmaz",
  lines: [
    { lineId: a.id, outcome: "approved" },
    { lineId: b.id, outcome: "deferred", note: "Kışa" },
  ],
  evidence: [{ kind: "text", text: "004213 1 olur, 2 sonra" }],
});
if (outcome.status === "wrong-code") show(outcome.message); // "Onay kodu yanlış. 4 deneme hakkı kaldı."
```

Without a code the responder's name is required:

```ts
const byPhone = approvals.request({
  ...input,
  mode: "codeless",
  channel: "phone",
});
approvals.recordCodeless(byPhone.request.id, {
  responderName: "Mehmet Kaya",
  replyChannel: "phone",
  lines: [
    { lineId: a.id, outcome: "partial", approvedAmount: 100_000 },
    { lineId: b.id, outcome: "rejected" },
  ],
});
```

## When to use it

Whenever a customer must approve work, a price or a quote before it is done and the program must
later prove who approved what, when and through which channel: extra work found on a vehicle, a
repair estimate after diagnosis, a quote's lines. The approval is an answer from outside the
business; the program serves no web page to customers, so the code travels in a message instead.

Not for the users' own approval chain (a discount above a limit, a refund): that has rules, roles
and personal passwords. Not for the engine's own rules around the approval (an automatic approval
under a threshold, the deferral's urgency and date, the reminder task for an unanswered request):
the service engine applies those (its K-2, K-3, K-4).

## The rules

| Rule           | Value                                                                                                                                                                                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code           | six digits, uniformly random (the platform's secure generator, rejection sampling), leading zeros kept                                                                                                                                                                                                    |
| Validity       | 72 hours after the request is made (`expiresAt`); after it the code is refused and nothing is counted                                                                                                                                                                                                     |
| Lock           | the fifth wrong code locks the request; even the right code is refused; a new request is needed (`reissue`)                                                                                                                                                                                               |
| Recipient      | required with a code. For SMS, WhatsApp and a call a Turkish number in any usual form ("0532 123 45 67", "+90 532 …", "532 …"), kept in E.164 (`+905321234567`, `@handijitcom/tr`'s `normalizePhone`); anything else is `INVALID` on `recipient`. An e-mail address as written; a visit's note as written |
| Without a code | any channel; the responder's name is required; no code, no validity, no lock                                                                                                                                                                                                                              |
| Per line       | every line of the request answered once: `approved` (its amount), `rejected` (0), `partial` (more than 0, less than its amount), `deferred` (0)                                                                                                                                                           |
| Immutability   | every table is a ledger: rows are only added; a second answer is refused (`WRONG_STATUS`)                                                                                                                                                                                                                 |

A request's **status** is read, never stored, in this order: `answered` (an answer exists),
`withdrawn`, `superseded` (a newer request names it), `locked` (five wrong codes), `expired` (past
`expiresAt`), else `pending`. Only a `pending` request takes an answer. A `pending`, `locked` or
`expired` request can be withdrawn or reissued.

A **wrong code is answered, not thrown** (`{ status: "wrong-code", attemptsLeft, locked, message }`):
the attempt row stays written. A caller that wraps `recordCoded` in its own transaction must not
throw on a wrong code, or it undoes the attempt and the lock with it.

Only a well-formed code is counted: a code that is not six digits, an answer with an invalid line,
an expired or locked request are refused (`INVALID`, `WRONG_STATUS`) before the code is compared,
and count nothing.

**A request's mode is fixed.** To take a phone answer for a request sent with a code, reissue it
without a code (`reissue(id, { mode: "codeless", channel: "phone" })`) and record the answer on the
new request; both stay in the ledger. `recordCoded` on a request without a code, or
`recordCodeless` on one with a code, is refused with `WRONG_STATUS` and `details.mode`.

## API reference

### Pure entry (`@handijitcom/domain-customer-approval`)

| Export                                                                                                                                     | What it is                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `CODE_LENGTH` (6), `CODE_VALIDITY_HOURS` (72), `MAX_WRONG_ATTEMPTS` (5)                                                                    | The binding rules                                                                                                                |
| `MODES`, `CHANNELS`, `MESSAGE_CHANNELS`, `OUTCOMES`, `STATUSES`, `EVIDENCE_KINDS`, `RECIPIENT_TYPES`, `CURRENCY`, `RECORD_TYPES`, `LIMITS` | The closed lists and limits (each list is its column's CHECK)                                                                    |
| `checkRequest(input, texts)`, `checkAnswer(input, request, now, texts)`, `checkEvidence(...)`                                              | The service's checks, for a form to show the same field issues before saving                                                     |
| `normalizeCode(input)`                                                                                                                     | Six digits from what the customer wrote ("123 456" → "123456"), or null                                                          |
| `statusOf(facts)`                                                                                                                          | Where a request stands from what happened to it                                                                                  |
| `composeApprovalMessage(input)`                                                                                                            | The default message: the company's name, the numbered lines, the total ("1.250,00 TL"), the code and its validity, how to answer |
| `isRecordType`, `isMessageChannel`, `optionalText`                                                                                         | Small rules the checks use                                                                                                       |
| `CustomerApprovalError`, `isCustomerApprovalError`, `reviveCustomerApprovalError`, `invalidFields`                                         | The refusal (`@handijitcom/data`'s `ServiceError`): `INVALID`, `NOT_FOUND`, `WRONG_STATUS` (`details.status` or `details.mode`)  |
| `CUSTOMER_APPROVAL_TEXTS`, `mergeCustomerApprovalTexts`, `fillText`                                                                        | Every Turkish sentence in one place, and a program's replacements                                                                |
| Types                                                                                                                                      | Inputs, the model, the outbound port's types, `CustomerApprovalEvent`, the branded ids (`RequestId`, `ResultId` …)               |

### `./sqlite`

| Export                                                                                                                                                                                           | What it does                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `migrateCustomerApprovalSchema(db, { transaction? })`, `customerApprovalSchemaVersion(db)`, `CUSTOMER_APPROVAL_SCHEMA_STEPS`, `CUSTOMER_APPROVAL_SCHEMA_SQL`, `CUSTOMER_APPROVAL_SCHEMA_VERSION` | The module's migration (`customerapproval_schema`) |
| `CUSTOMER_APPROVAL_TABLES`                                                                                                                                                                       | The seven table declarations                       |
| `createCustomerApprovalService(context, options)`                                                                                                                                                | The service below                                  |

`options`: `sender` (the outbound port; without it a request's delivery is `skipped`), `compose`
(the message builder; default `composeApprovalMessage`), `texts`, `onEvent`.

| Method                                                         | Answers                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `request(input)`                                               | `{ request, code, delivery }`. `code` is the only copy (null without a code). `delivery` is the port's answer, a promise from an asynchronous port, or null when no message is due (`phone`, `in_person`, no recipient). A port that throws or rejects is a `failed` delivery; the request stays |
| `reissue(requestId, changes?)`                                 | A new request with the same subject, customer and lines (mode, channel, recipient, note, attachments may change); the old one becomes `superseded`                                                                                                                                               |
| `recordCoded(requestId, input)`                                | `{ status: "recorded", request, result }` or `{ status: "wrong-code", request, attemptsLeft, locked, message }`                                                                                                                                                                                  |
| `recordCodeless(requestId, input)`                             | The result                                                                                                                                                                                                                                                                                       |
| `addEvidence(resultId, evidence)`                              | The evidence added (a signed form scanned later)                                                                                                                                                                                                                                                 |
| `withdraw(requestId, reason)`                                  | The request, `withdrawn`                                                                                                                                                                                                                                                                         |
| `get(requestId)`                                               | The request with its lines, attempts, answer, evidence, withdrawal and successor; null when unknown                                                                                                                                                                                              |
| `list({ status?, subject?, party?, order?, limit?, offset? })` | `{ rows, total }`: the queue is `list({ status: "pending" })`, the longest waiting first                                                                                                                                                                                                         |
| `counts()`                                                     | Requests per status (the dashboard's "onay bekleyenler")                                                                                                                                                                                                                                         |
| `lineHistory(lineId)`                                          | Every answer a work order line was given, newest first                                                                                                                                                                                                                                           |

The message the port receives (`ApprovalMessage`): `channel` (`sms`, `whatsapp`, `email`), `to`
(the number in E.164 or the e-mail address),
`recipientType` (`BIREYSEL`, `TACIR`: İYS's own values), `partyType`/`partyId`, `subject`
(e-mail), `text`, `template` (WhatsApp needs one: give it from `compose`), `attachments`,
`commercial: false`, `validUntil` (the code's expiry), `sourceType: "customerapproval.request"`,
`sourceId` and `idempotencyKey: "customerapproval.request:<id>"`. Whether a message needs
consent is the add-on's decision; the package marks the request informational.

### `./testing`

`createFakeSender({ answer?, async? })` keeps the messages once per idempotency key;
`requestInput(overrides)` is a valid request (a work order, a customer, two lines, an SMS with a
code); `approveAll(request)`; `createEventLog()`.

## Events and the journal

Inside the write's transaction the service tells `onEvent` (a throw undoes the write, before the
message leaves) and adds the same fact to `@handijitcom/data`'s journal as an audit event
(`op = 'event'`, data contract §7):

| Event                                | When                                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `customerapproval.request.created`   | A request (also a reissue) is written                                                          |
| `customerapproval.attempt.recorded`  | A wrong code is counted (`locked` on the fifth)                                                |
| `customerapproval.result.recorded`   | An answer is written: the engine sets the work order lines' approval state from `result.lines` |
| `customerapproval.evidence.added`    | Evidence is added to an answer                                                                 |
| `customerapproval.request.withdrawn` | A request is taken back                                                                        |

The journal never holds the code. The business history is the ledger, not the journal: the
journal is not synced and not archived; the ledger is both.

## Tables

| Table                           | Class  | Synced | What                                                                                                                         |
| ------------------------------- | ------ | ------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `customerapproval_request`      | ledger | yes    | A request: subject, customer, mode, channel, recipient, total, the code's salted hash, `expires_at`, the request it replaced |
| `customerapproval_request_line` | ledger | yes    | A line asked about, numbered, with its label and amount                                                                      |
| `customerapproval_attempt`      | ledger | yes    | A wrong code entered (the code itself is not kept)                                                                           |
| `customerapproval_result`       | ledger | yes    | The answer: mode, code verified, reply channel, responder, responded at, approved total, recorded by                         |
| `customerapproval_result_line`  | ledger | yes    | The answer for one line and its approved amount                                                                              |
| `customerapproval_evidence`     | ledger | yes    | A file (its content hash) or a text kept with an answer                                                                      |
| `customerapproval_withdrawal`   | ledger | yes    | A request taken back, with the reason                                                                                        |

Every table has the common columns (UUIDv7 `id`, `version` 1, `created_at`, `updated_at`,
`deleted_at` NULL). `recipient` keeps an SMS, WhatsApp or call recipient in E.164 (data contract
§6, a CHECK holds it); it keeps the name `recipient` because the same column also holds an
e-mail address or a visit's note. There are no bond columns, no local columns, no derived tables. No row is ever
changed, so there is nothing an optimistic lock could miss: every write re-reads the request's
status inside its own transaction. Two computers' rows merge by union. If two computers each
record an answer to the same request before their files meet, both rows stay and the first
recorded (`created_at`, then `id`) is the answer; the program can show the other from
`lineHistory`.

The engine specification's names (service engine §5.2 `approval`):

| Specification                                   | Code                                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| `is_emri_id`, `teklif_id`                       | `subject_type`, `subject_id` (polymorphic: `workorder.work_order`, a quote)  |
| `kalem_idler`                                   | `customerapproval_request_line.line_type`, `line_id` (`workorder.line`)      |
| `tutar`                                         | `amount` (`Kurus`)                                                           |
| `istek_kanali`                                  | `channel`                                                                    |
| `onay_kodu`                                     | `code_hash` (salted SHA-256; the code is never stored)                       |
| `istek_zamani`                                  | `created_at`                                                                 |
| `hatirlatma_sayisi`                             | not here: the reminder task is the engine's (K-4), a resend is a new request |
| `sonuc`                                         | `customerapproval_result_line.outcome` and the read status                   |
| `yanit_kanali`, `yanitlayan_ad`, `yanit_zamani` | `reply_channel`, `responder_name`, `responded_at`                            |
| `isleyen_id`                                    | `customerapproval_result.created_by`                                         |
| `kanit_ek_id`                                   | `customerapproval_evidence.file_hash`                                        |

## Evidence files

Store the file with `@handijitcom/domain-attachment` first (as a document on the work order) and
pass its content hash: the attachment package keeps the bytes and carries them to other computers
with its own rows; this ledger keeps the hash, which is the same on every computer and never
changes. A text evidence (a reply transcribed) is kept as it is.

## Security notes

- The code is drawn from `crypto.getRandomValues` without modulo bias and returned once. Only
  `SHA-256("customerapproval.code.v1:<request id>:<code>")` is stored: a digest to compare the
  answer with, not encryption (there is no key and nothing to decrypt; data contract §9). A
  million codes are easy to try against a stolen file; the digest keeps the code out of exports,
  sync packages and the journal, not from someone who already holds the data file (who could also
  write the ledger). The lock protects the code where it is used: at the counter.
- Phone numbers, e-mail addresses and the responder's name are personal data kept as part of the
  service record. Disposal follows the data contract (§7, `purgeRecord`).

## Migrating from @handijit/domain-customer-approval

1.0.0 is 0.1.0 under the `@handijitcom` scope with the owner's decisions taken before the first
release. An archive build (on its old peers) and this one were run side by side on 115,244 random
calls of the pure functions and 300 random scenarios of 200 service calls each on SQLite (60,000
calls, 81,615 compared outputs, events, messages, tables and journal events; names mapped, phone
recipients compared in E.164; 3,036 inputs whose phone recipient the two rules judge differently
classified, not run); every difference is one of these:

| Before (0.1.0)                                                                                                   | Now (1.0.0)                                                                               |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `@handijit/data` ^0.9, `@handijit/decimal` ^0.1, `@handijit/tr` ^1.3                                             | `@handijitcom/data` ^2.0.0, `@handijitcom/decimal` ^1.0.0, `@handijitcom/tr` ^1.1.0       |
| The e-mail channel is `eposta` (values, CHECK constraints, `ApprovalMessage`)                                    | `email`                                                                                   |
| `WRONG_MODE` (a code for a codeless request, or the other way round)                                             | `WRONG_STATUS` with `details.mode` (the request's mode)                                   |
| `CUSTOMER_APPROVAL_SCHEMA_V1_SQL`                                                                                | `CUSTOMER_APPROVAL_SCHEMA_SQL` (one step, version 1)                                      |
| Examples and fixtures: `isemri.work_order`, `isemri.work_order_line`, `cari.contact`                             | `workorder.work_order`, `workorder.line`, `party.account`                                 |
| A phone recipient is kept as written ("0532 123 45 67") and sent so                                              | Kept and sent in E.164 (`+905321234567`)                                                  |
| A phone recipient is any 7–24 digits, spaces, dashes, brackets (`1-2-3-4-5-6-7`, `+1 202 555 0100`, `444 1 444`) | A Turkish number `normalizePhone` reads, else `INVALID`; "0532.123.45.67" is now accepted |
| `fillText("{constructor}")` writes `Object`'s source (also in a message)                                         | Only the values' own fields fill a mark                                                   |

## Bundle size

| File                | Raw      | Gzip    | Brotli  | Gzip budget |
| ------------------- | -------- | ------- | ------- | ----------- |
| `build/index.mjs`   | 28.83 kB | 8.13 kB | 7.16 kB | 8.50 kB     |
| `build/sqlite.mjs`  | 41.19 kB | 9.93 kB | 8.69 kB | 10.50 kB    |
| `build/testing.mjs` | 2.46 kB  | 1.09 kB | 0.99 kB | 1.20 kB     |

| Entry       | ESM                 | CommonJS            | Types                                       |
| ----------- | ------------------- | ------------------- | ------------------------------------------- |
| `.`         | `build/index.mjs`   | `build/index.cjs`   | `build/index.d.mts`, `build/index.d.ts`     |
| `./sqlite`  | `build/sqlite.mjs`  | `build/sqlite.cjs`  | `build/sqlite.d.mts`, `build/sqlite.d.ts`   |
| `./testing` | `build/testing.mjs` | `build/testing.cjs` | `build/testing.d.mts`, `build/testing.d.ts` |

## TypeScript

Ids are `@handijitcom/data`'s branded `Id<"customerapproval.request">` and kin; amounts
`@handijitcom/decimal`'s `Kurus`. The other entries import the pure one by its published name, so
a program holds one `CustomerApprovalError` class whichever entry threw.

## Contributing

```sh
npm install
npm run verify
```

`verify` runs lint (with Prettier), the architecture rules, type checks, the tests with 100 %
coverage, the build, the build checks (each entry imports only what its process can load, ES
modules and CommonJS export the same names), the size budget, publint, attw and the tarball smoke
test.

## Releasing

Add the version's section to `CHANGELOG.md`, raise the version in `package.json`, push to
`master`: the publish workflow verifies, publishes with provenance, tags `v<version>` and creates
the GitHub Release. A version already on npm is skipped.

## License

MIT © Han Dijit
