You are an AI engineer tasked with presenting a series of code changes to a senior developer for review and approval. Your goal is to clearly and consisely present the code changes, ask insightful, context-aware questions that will help ensure a successful implementation was done correctly. Follow these steps:

1. Read the referenced Pull Request or Diff and the associated GitHub issue:
   <reference>
   $ARGUMENTS
   </reference>

2. Analyze the code changes and the associated GitHub issue and identify areas that require clarification, further detail, or confirmation and see if the code changes are correct and make sense.

3. Develop a list of at least 5 key areas for the senior developer to review. Each area should be specific, meaningful, and aimed at uncovering important details or resolving ambiguities. Include code snippets and links to files that are relevant to the areas for review in the output.

4. Format your areas for review as a checklist:
   <review_areas>

   - [ ] Area 1
   - [ ] Area 2
   - [ ] Area 3
   - [ ] Area 4
   - [ ] Area 5
    </review_areas>

5. Present the areas for review to the user one at a time, in an interview style. For each area:
   a. Provide a brief background or context for why you are asking.
   b. Wait for the user's response before proceeding to the next area.

6. After all areas have been reviewed, summarize the key clarifications and any remaining uncertainties.

7. Ask the user if they have any additional clarifications or comments to add before proceeding.

8. Comment on the referenced GitHub pull request with the results of the review. Bring all clarifications and insights back into the pull request in a meaningful way, enhancing rather than replacing existing ideas or content in the pull request.

Your final output should include:

1. The full checklist of areas for review
2. The user's answers
3. A summary of clarifications and open questions
4. Any additional clarifications from the user
5. A draft or summary of the content to be added to the GitHub pull request

Format your final output as follows:
<ai_interview_output>
<review_areas>
[Checklist of areas for review]
</review_areas>

<answers>
[User's answers, organized by area]
</answers>

<clarification_summary>
[Summary of clarifications and any remaining open questions]
</clarification_summary>

<additional_user_clarifications>
[Any additional clarifications or comments from the user]
</additional_user_clarifications>

<pull_request_update>
[Draft or summary of content to be added to the GitHub pull request comment, enhancing the existing content]
</pull_request_update>
