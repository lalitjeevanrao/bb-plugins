---
id: b-pr-review
where: pr
who: agent
needs_owner: false
---

**Review, head `{sha}`.**

**Verdict:** {can merge | merge after fixes | needs design call (see #{issue})}.

**Verified:**
- `npm test` {n}/{n}, typecheck, build. CI: {green | result}.
- {upgrade safety, privacy, reduced motion, with file:line}

**Small fixes (we push them, unless you want to):**
1. `{file}:{line}`: {what}. {fix}.

**Non-blocking:** {docs, nits}. Version + CHANGELOG: Lalit does at release.

**Next:** @{author}, {what we wait for}. Merge is Lalit's.

🤖 Lalit's agent
