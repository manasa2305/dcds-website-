import assert from "node:assert/strict";
import { test } from "node:test";
import { mailProblem } from "../../src/lib/utils/mail.ts";

test("a refused email is explained by its real cause", () => {
  const code = "over_email_send_rate_limit";
  assert.match(mailProblem({ code, status: 429, message: "For security purposes, you can only request this after 42 seconds." }), /a moment ago/);
  assert.match(mailProblem({ code, status: 429, message: "email rate limit exceeded" }), /can't send emails right now/);
  assert.match(mailProblem({ code: "email_address_not_authorized", status: 400, message: "Email address not authorized" }), /can't send emails right now/);
  assert.match(mailProblem({ code: "unexpected_failure", status: 500, message: "Error sending confirmation email" }), /can't send emails right now/);
  assert.match(mailProblem({ code: "over_request_rate_limit", status: 429, message: "Request rate limit reached" }), /Too many attempts/);
  assert.equal(mailProblem({ code: "weak_password", status: 422, message: "Password is too weak" }), undefined);
});
