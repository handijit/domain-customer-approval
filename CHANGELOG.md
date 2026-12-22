# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.1.0] - 2026-12-22

### Added

- `moveSubject(type, fromId, toId, reason?)`: when two cards become one, moves the requests about
  the card or sent to it, and their lines inside the merge's transaction (`SubjectMover`,
  `SubjectMove`).

## [2.0.0] - 2026-12-19

### Removed

- The outbound port, which existed only for the message add-on (D43: no add-ons): the service's
  `sender` and `compose` options, `RequestOutcome.delivery`, `ApprovalSender`,
  `ApprovalMessage`, `ApprovalDelivery`, `ApprovalComposer`, `ComposedMessage`, `ComposeInput`,
  `MessageAttachment`, `MessageTemplate`, `composeApprovalMessage`, the request's `attachments`
  (`LIMITS.attachments`), the testing entry's `createFakeSender`, and the `delivery` and
  `message` texts. `request` and `reissue` answer `{ request, code }`: the program shows the
  code once and the user passes it on to the customer.
- The recipient type (`recipientType`, `RECIPIENT_TYPES`, `RecipientType`), which only the
  message add-on read; the column `customerapproval_request.recipient_type` is dropped from the
  one schema step (no installed database exists).

## [1.1.0] - 2026-12-13

### Added

- `CUSTOMER_APPROVAL_MODULE` from `/sqlite`: the module (`customerapproval`) for `@handijitcom/engine-kit`'s migration
  chain, so an engine declares it without an adapter.

## [1.0.0] - 2026-12-12

First release under the `@handijitcom` scope: previously `@handijit/domain-customer-approval`
0.1.0, unpublished and used by no program, so the owner's decisions of 12 December 2026 are taken
here instead of in a later major: English names, the data contract's refusal codes and one schema
step. The three entries are the same (`@handijitcom/domain-customer-approval`, `/sqlite`,
`/testing`). An archive build (on its old peers) and this one were run side by side on 115,244
random calls of the pure functions and 300 random scenarios of 200 service calls each on SQLite
(60,000 calls; outputs, events, messages, tables and journal events compared, names mapped, phone
recipients compared in E.164); they differ only where listed below. [The README's migration table](./README.md#migrating-from-handijitdomain-customer-approval)
lists each change.

### Changed

- **Renamed** to `@handijitcom/domain-customer-approval`; the entries import each other by the new
  name.
- **The e-mail channel is `email`** (was `eposta`, data contract §14: enum values in English): in
  `MESSAGE_CHANNELS`, `CHANNELS`, the `channel` and `reply_channel` CHECK constraints and the
  `ApprovalMessage` handed to the port. `RECIPIENT_TYPES` keep İYS's own `BIREYSEL` and `TACIR`.
- **A phone recipient is kept in E.164** (data contract §6): for SMS, WhatsApp and a call the
  recipient goes through `@handijitcom/tr`'s `normalizePhone`, so "0532 123 45 67",
  "+90 532 123 45 67" and "532 123 45 67" are all stored and sent as `+905321234567`; a number it
  does not read (a foreign number, a short code, `1-2-3-4-5-6-7`) is refused as `INVALID` on
  `recipient`, and "0532.123.45.67" is now accepted. The package's own phone pattern is gone. A
  CHECK holds the E.164 form; the column keeps the name `recipient` because it also holds an
  e-mail address (unchanged) or a visit's note (as written).
- **A request answered in the other mode is refused with `WRONG_STATUS`** and `details.mode` (the
  request's mode), instead of the package's own `WRONG_MODE`: every refusal is a data contract
  §10 code (`INVALID`, `NOT_FOUND`, `WRONG_STATUS`). The sentence is the same.
- `CUSTOMER_APPROVAL_SCHEMA_V1_SQL` → `CUSTOMER_APPROVAL_SCHEMA_SQL`: the tables in one step
  (`CUSTOMER_APPROVAL_SCHEMA_VERSION` 1).
- The record types in the examples, the fixtures and the comments follow the data contract's
  names: `workorder.work_order`, `workorder.line`, `party.account` (were `isemri.work_order`,
  `isemri.work_order_line`, `cari.contact`). The package takes any `<short name>.<entity>`.
- The default message formats amounts with `@handijitcom/tr`'s `formatLira` ("1.250,00 TL", as
  before).
- **Peers**: `@handijitcom/data` ^2.0.0 (was `@handijit/data` ^0.9.0), `@handijitcom/decimal`
  ^1.0.0 (was ^0.1.1) and `@handijitcom/tr` ^1.1.0 (was ^1.3.0). Data 2.0 keeps an audit event's
  type in the journal entry's `changes.event` (was `changes.type`).
- The source follows the house layout (`lib/constants`, `lib/core`, `lib/modules`, `lib/helpers`,
  `lib/types`, one public function per module); the tooling comes from `@handijitcom/config`;
  `verify` adds a build check and the tarball smoke test installs the peers from npm.

### Fixed

- `fillText` filled a mark named after an `Object` member (`{constructor}`, `{valueOf}`) with that
  member's source, so a program's sentence with such a mark put JavaScript source into the
  customer's message; only the values' own fields fill a mark now.
- Tests: the schema test imported `SchemaTooNewError` from an entry that no longer has it, so its
  `toThrow` checked nothing.

### Removed

- The `contract` step (`@handijit/program-tools`) and the sample database it read; the data
  contract's checks are the package's own unit tests (a sync round trip between two files stays).

## [0.1.0] - 2026-11-13

The customer's approval.

### Added

- Seven ledger tables on the data contract (`CUSTOMER_APPROVAL_TABLES`,
  `migrateCustomerApprovalSchema`): requests, their lines, wrong attempts, answers, the answers'
  lines, evidence and withdrawals; amounts in `Kurus`, the closed lists as CHECK constraints.
- `createCustomerApprovalService`: `request` (a six-digit one-time code from the platform's
  secure generator, valid 72 hours, only its salted hash stored; the message through the
  `ApprovalSender` outbound port), `reissue`, `recordCoded` (a wrong code is counted and
  answered, the fifth locks the request), `recordCodeless` (the responder's name required),
  per-line results (approved, rejected, partial with its amount, deferred), `addEvidence`,
  `withdraw`, `get`, `list` (the approval queue), `counts`, `lineHistory`.
- In-transaction events for `onEvent` and the same facts as audit events in the data journal.
- The pure checks (`checkRequest`, `checkAnswer`, `checkEvidence`), `statusOf`, `normalizeCode`,
  the default message (`composeApprovalMessage`), Turkish texts in one place and
  `CustomerApprovalError` on data's `ServiceError`.
- `./testing`: `createFakeSender`, `requestInput`, `approveAll`, `createEventLog`.

[1.1.0]: https://github.com/handijit/domain-customer-approval/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/handijit/domain-customer-approval/releases/tag/v1.0.0
[0.1.0]: https://github.com/handijit/domain-customer-approval/releases/tag/v0.1.0
