// Policy decision helpers.
//
// Policy rules return booleans; these name the intent at the call site and
// keep the deny-by-default rule readable:
//
//   definePolicy({
//     update: (user, post) => (post.authorId === user.id ? allow() : deny()),
//   })

/** Affirmative policy result (typed `true`). */
export function allow(): true {
  return true;
}

/** Negative policy result (typed `false`) — the default outcome. */
export function deny(): false {
  return false;
}
