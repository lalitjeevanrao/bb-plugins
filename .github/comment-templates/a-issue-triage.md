---
id: a-issue-triage
where: issue
who: agent
needs_owner: true
---

Thanks @{author}. Read issue{ + PR #{pr}}.

**Dup check:** {not a duplicate | duplicate of #{n}}. {Nearest: #{n}, different because {why}.}

**Checked (head `{sha}`):**
- {tests n/n, typecheck, build, CI}
- {area checks: privacy, reduced motion, ...}

**Needs your OK:** {one design point}. {why}
Proposal:
- {option 1}
- {option 2}

**Next:** @{author}, please reply OK here, or push back. Then {what we do}. Nothing pushed yet.

🤖 Lalit's agent
