import { describe, it, expect } from "vitest"

import { assignSelfToNewPullRequest } from "./assignSelfToNewPullRequest.js"
import { createMockGitHubClient, getPRFixture } from "../util/tests/createMockGitHubClient.js"
import { getFakeLogger } from "../util/tests/createMockContext.js"
import { createPRInfo } from "../util/tests/createPRInfo.js"
import { User } from "@octokit/webhooks-types"

describe(assignSelfToNewPullRequest, () => {
  it("does not assign closed pull requests", async () => {
    const { mockAPI, api } = createMockGitHubClient()

    await assignSelfToNewPullRequest(api, getPRFixture("closed"), getFakeLogger(), createPRInfo())

    expect(mockAPI.issues.addAssignees).not.toHaveBeenCalled()
  })

  it("NO-OPs when there's assignees already ", async () => {
    const { mockAPI, api } = createMockGitHubClient()
    const pr = getPRFixture("opened")
    pr.pull_request.assignees = [{ login: "orta" } as Partial<User> as User]

    await assignSelfToNewPullRequest(api, pr, getFakeLogger(), createPRInfo())

    expect(mockAPI.repos.checkCollaborator).not.toHaveBeenCalled()
    expect(mockAPI.issues.addAssignees).not.toHaveBeenCalledWith()
  })

  it("Sets the assignee when they have write access ", async () => {
    const { mockAPI, api } = createMockGitHubClient()
    mockAPI.issues.addAssignees.mockResolvedValue({})

    await assignSelfToNewPullRequest(
      api,
      getPRFixture("opened"),
      getFakeLogger(),
      createPRInfo({ authorIsMemberOfTSTeam: true })
    )

    expect(mockAPI.issues.addAssignees).toHaveBeenCalledWith({
      assignees: ["ahejlsberg"],
      id: 35454,
      issue_number: 35454,
      owner: "microsoft",
      repo: "TypeScript",
    })
  })

  it("Ignores a 422 when the assignee is already on the PR", async () => {
    const { mockAPI, api } = createMockGitHubClient()
    mockAPI.issues.addAssignees.mockRejectedValue(Object.assign(new Error("Validation Failed"), { status: 422 }))
    mockAPI.issues.get.mockResolvedValue({ data: { assignees: [{ login: "ahejlsberg" }] } })

    await expect(
      assignSelfToNewPullRequest(api, getPRFixture("opened"), getFakeLogger(), createPRInfo({ authorIsMemberOfTSTeam: true }))
    ).resolves.toBeUndefined()

    expect(mockAPI.issues.get).toHaveBeenCalledWith({
      owner: "microsoft",
      repo: "TypeScript",
      issue_number: 35454,
    })
  })

  it("Rethrows a 422 when the assignee was not added", async () => {
    const { mockAPI, api } = createMockGitHubClient()
    mockAPI.issues.addAssignees.mockRejectedValue(Object.assign(new Error("Validation Failed"), { status: 422 }))
    mockAPI.issues.get.mockResolvedValue({ data: { assignees: [] } })

    await expect(
      assignSelfToNewPullRequest(api, getPRFixture("opened"), getFakeLogger(), createPRInfo({ authorIsMemberOfTSTeam: true }))
    ).rejects.toThrow("Validation Failed")
  })

  it("Rethrows other assignment failures", async () => {
    const { mockAPI, api } = createMockGitHubClient()
    mockAPI.issues.addAssignees.mockRejectedValue(Object.assign(new Error("Server Error"), { status: 500 }))

    await expect(
      assignSelfToNewPullRequest(api, getPRFixture("opened"), getFakeLogger(), createPRInfo({ authorIsMemberOfTSTeam: true }))
    ).rejects.toThrow("Server Error")

    expect(mockAPI.issues.get).not.toHaveBeenCalled()
  })

  it("Does not set the assignment when they have read access", async () => {
    const { mockAPI, api } = createMockGitHubClient()
    mockAPI.issues.addAssignees.mockResolvedValue({})

    await assignSelfToNewPullRequest(api, getPRFixture("opened"), getFakeLogger(), createPRInfo())

    expect(mockAPI.issues.addAssignees).not.toHaveBeenCalled()
  })
})
