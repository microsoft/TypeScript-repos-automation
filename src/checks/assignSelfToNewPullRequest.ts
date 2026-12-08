import { PullRequestEvent } from "@octokit/webhooks-types"
import { Octokit } from "@octokit/rest"
import type { PRInfo } from "../anyRepoHandlePullRequest.js"
import { Logger } from "../util/logger.js"

/**
 * If the PR comes from a core contributor, set themselves to be the assignee
 * if one isn't set during the creation of the PR.
 */
export const assignSelfToNewPullRequest = async (api: Octokit, payload: PullRequestEvent, logger: Logger, info: PRInfo) => {
  const { repository: repo, pull_request } = payload
  if (pull_request.state === "closed") {
    return logger.info("Skipping because the pull request is already closed")
  }
  if (pull_request.assignees.length > 0) {
    return logger.info("Skipping because there are assignees already")
  }

  const author = pull_request.user

  const thisIssue = {
    repo: repo.name,
    owner: repo.owner.login,
    id: pull_request.number,
    issue_number: pull_request.number,
  }

  if (info.authorIsMemberOfTSTeam) {
    logger.info(`Adding ${author.login} as the assignee`)
    await addAssignees(api, { ...thisIssue, assignees: [author.login] })
  } else {
    logger.info(`Skipping because they are not a TS team member`)
  }
}

type AddAssigneesParams = Parameters<Octokit["issues"]["addAssignees"]>[0]

/**
 * GitHub sends several webhooks at once when a PR is opened, so concurrent
 * invocations can race to add the same assignee and hit a 422 validation error.
 * Re-fetch the issue on 422 and treat it as success if the requested assignees
 * are already present.
 */
export const addAssignees = async (api: Octokit, params: AddAssigneesParams) => {
  try {
    await api.issues.addAssignees(params)
  } catch (error) {
    if ((error as { status?: number }).status === 422 && params?.assignees?.length) {
      const { data: issue } = await api.issues.get({
        owner: params.owner,
        repo: params.repo,
        issue_number: params.issue_number,
      })
      const existing = new Set((issue.assignees ?? []).map(a => a.login.toLowerCase()))
      if (params.assignees.every(login => existing.has(login.toLowerCase()))) {
        return
      }
    }
    throw error
  }
}
