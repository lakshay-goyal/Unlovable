# PRD — Architecture revamp (versioned projects, reliable previews, diff-based edits)

Source document reviewed alongside this PRD: `docs/architecture-revamp.html`
(architecture review, Nov 2026, commit 25767cf).

Request as given by the user (verbatim):

> Hey, can you analyze the current repository and explore it properly? In this
> repository, we also have an HTML file in the docs folder, which is
> highlighting the entire architecture, and instruction, or this suggestion, you
> can say.
>
> I want you to generate the entire spec generation for the entire architectural
> VM, which is being suggested here. Based on that, make the changes in the
> current architecture of the entire application in such a way that it could be
> able to perform all the tasks which are being mentioned in this, including all
> the updation of any project. It also should ensure that we are providing a
> better UI response to the users' queries based on multiple MCP calls and tool
> calling, or having multiple skills, or performing the internet website
> crawling to generate a better response.
>
> For now, I only want you to focus more on the architectural point of view
> instead of looking into the AI agents' flow. Currently, focus more on the
> software part of the application, in which you are just making sure that the
> user can generate the application. The application is properly connected with
> E2B sandboxes and also performing the heartbeat for the sandbox to ensure it
> will stay open for the given session, which we are providing to the user.
>
> As long as the user is being actively presented on our application or on that
> particular page, then this sandbox for that user should be open while they are
> using the application. Also provide a feature in which we can also update the
> existing application based on the user's prompt. We are generating the
> response in the Git diff format and making the changes on top of the existing
> application, and also maintaining the history for each and every updation that
> we have made till now (for having an entire conversational history and also
> the changes that we have made on each and every step of it).
>
> In the current architecture, it has mentioned multiple kinds of approaches we
> could take to enhance the quality of the interconnectivity of multiple
> services and also make sure that they have less fault tolerance in the
> architecture. We are not stopping the sandbox, or just ensuring that each and
> every API call is working fine alongside with the server-side trending for the
> response we are showing on the user's frontend.
>
> It has mentioned multiple edge cases and the gaps it is able to find. To
> resolve these, multiple worktrees and the subagents. Since it's a big task,
> multiple agent subagents perform each and every task.
>
> For now, first, your task is to generate the entire generation only and ignore
> the implementation part. Generate the entire spec and break it down into
> multiple steps of execution that we should be performing one by one. For each
> task or each spec file, we are incrementally changing the application and
> making one service fault-tolerant and production-ready at a time. Make the
> architecture in such a way that it would be easier to make any kind of changes
> to it.
>
> Also, make sure that each and every spec is being well written and properly in
> depth, including each and every detail or all the changes that we are required
> to perform while implementing that particular spec in any workpiece. While you
> are generating the spec, also have in your mind that we all have to run all
> the specs in multiple worktrees in parallel. Each and every spec should be
> implemented in parallel on multiple worktrees.
>
> Generate these specs in such a way that there won't be any kind of
> interdependency between them. If there is any kind of interdependency,
> generate those specs with a label of 0 at the front. I should run that spec
> first to resolve all the interdependency between the entire repository. After
> running the spec if I run all the remaining specs in parallel, then I won't
> get any kind of issues.
>
> While doing the implementation part, just make sure that in this spec you are
> adding each and every detail of it, including all the implementation you are
> going to make and all the backend changes that you are going to make. Just
> make sure of that.
>
> Currently we are not focusing too much on the frontend of this application at
> all. Currently we are majorly focusing on the backend side to make this
> project's performance even better and less fault-tolerant. Also since it's a
> personal project, I want that after implementing each and every spec, I can
> get a better understanding around it.
>
> Also mention in each and every spec that the implementation should be written
> in a very beginner-friendly way so that it looks like any first-year student
> has just started learning about development and building his first project.
> While I'm reviewing the entire architecture or the code, it would be easier
> for me to understand each and every bit of it and how things are working.
>
> Just have in your mind that for the implementation, make sure to not add any
> kind of unrequired complex features or piece of code, like JSX or any complex
> validations part. Focus more on beginner-friendly code generation so it would
> be easier, even for the fresher who doesn't have any development background,
> to get an understanding of how each and every bit of the thing is working.
>
> Just make sure that the naming convention for each and every function and
> class should be well written. Even a longer naming convention should be fine,
> so it would be easier for me to understand the usage and the actual use of any
> functions or the classes based on their naming convention.
