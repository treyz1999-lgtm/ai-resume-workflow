/** Only fit failures are eligible for the bounded planner rewrite loop.
 * Compiler/auth/transport failures must remain failures, never partial PDFs. */
export function isCorrectableFitFailure(error: unknown): error is Error {
  return error instanceof Error && /must fit one page|overflows its layout|overflows the printable page|overflows the page|extends outside the printable page|outside (?:the )?(?:printable )?page bounds/i.test(error.message);
}

export function correctionFailureFeedback(validation: unknown, failure: unknown): Error {
  const describe = (error: unknown) => error instanceof Error ? error.message : "Unknown failure.";
  return new Error(describe(validation) + "\nThe bounded correction could not finish: " + describe(failure), {cause:failure});
}
