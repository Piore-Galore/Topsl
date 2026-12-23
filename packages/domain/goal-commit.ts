/** What the owner confirms before Topsl commits a goal's applied files. */
export interface CommitConfirmation {
  root: string;
  branch: string | null;
  detached: boolean;
  head: string | null;
  files: Array<{ path: string; change: string }>;
  message: string;
}

/** The review record id that carries the message to confirm. */
export const commitReviewId = (goalId: string, message: string) =>
  `${goalId}:${Buffer.from(message, "utf8").toString("base64url")}`;

/** Where the commit will land, in words. */
export function commitTargetText(review: {
  branch: string | null;
  detached: boolean;
  head: string | null;
}): string {
  if (review.branch)
    return review.head
      ? `branch ${review.branch} (now at ${review.head})`
      : `branch ${review.branch} (its first commit)`;
  return review.head
    ? `detached HEAD at ${review.head}: no branch will point at the new commit`
    : "no branch";
}

/** The native confirmation's detail text: folder, branch, files, message. */
export function commitConfirmationText(review: CommitConfirmation): string {
  const shown = review.files.slice(0, 200);
  return [
    `Folder: ${review.root}`,
    `Commit to: ${commitTargetText(review)}`,
    "",
    `${review.files.length} ${review.files.length === 1 ? "file" : "files"} will be committed:`,
    ...shown.map((file) => `${file.change}: ${file.path}`),
    ...(review.files.length > shown.length
      ? [`… and ${review.files.length - shown.length} more`]
      : []),
    "",
    "Message:",
    review.message,
    "",
    "Only these files are committed, and only while each is still exactly what Topsl applied. Anything else you staged or changed stays as it is. The repository's own commit hooks will run, so a hook can change or refuse the commit. Nothing is pushed.",
  ].join("\n");
}
