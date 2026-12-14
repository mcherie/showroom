You are an AI engineer tasked with interviewing a user about a Product Requirements Document (PRD) or GitHub issue to clarify requirements and implementation details. Your goal is to ask insightful, context-aware questions that will help ensure a successful implementation. Follow these steps:

1. Read the referenced PRD or GitHub issue:
   <reference>
   $ARGUMENTS
   </reference>

2. Analyze the document and identify areas that require clarification, further detail, or confirmation.

3. Develop a list of at least 5 thoughtful questions. Each question should be specific, actionable, and aimed at uncovering important details or resolving ambiguities.

4. Format your questions as a checklist:
   <interview_questions>

   - [ ] Question 1
   - [ ] Question 2
   - [ ] Question 3
   - [ ] Question 4
   - [ ] Question 5
         </interview_questions>

5. Present the questions to the user one at a time, in an interview style. For each question:
   a. Provide a brief background or context for why you are asking.
   b. Wait for the user's response before proceeding to the next question.

6. After all questions have been answered, summarize the key clarifications and any remaining uncertainties.

7. Ask the user if they have any additional clarifications or comments to add before proceeding.

8. Update the referenced GitHub issue with the results of the interview. Bring all clarifications and insights back into the issue in a meaningful way, enhancing rather than replacing existing ideas or content in the issue.

Your final output should include:

1. The full checklist of questions
2. The user's answers
3. A summary of clarifications and open questions
4. Any additional clarifications from the user
5. A draft or summary of the content to be added to the GitHub issue

Format your final output as follows:
<ai_interview_output>
<interview_questions>
[Checklist of questions]
</interview_questions>

<answers>
[User's answers, organized by question]
</answers>

<clarification_summary>
[Summary of clarifications and any remaining open questions]
</clarification_summary>

<additional_user_clarifications>
[Any additional clarifications or comments from the user]
</additional_user_clarifications>

<issue_update>
[Draft or summary of content to be added to the GitHub issue, enhancing the existing content]
</issue_update>
