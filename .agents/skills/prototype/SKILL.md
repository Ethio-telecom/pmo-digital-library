---
name: prototype
description: Build a throwaway prototype to answer a design question reading the code cannot settle. Use when a state model, business rule, or screen layout needs to be tried before it is designed.
---

# Prototype

A prototype is throwaway code that answers one question. Write the question at the top of the prototype before building.

- **"Is this state model or rule right?"** Build one self-contained HTML file. Keep the logic in a pure module: states, events, and the transitions allowed between them. Render the full current state after every action, with a button per event and a guided scenario for each awkward case: the happy path, an edge case, and an attempt at something that should be refused. Label everything in domain language so a non-developer can drive it.
- **"What should this look like?"** Build a few clearly different variants of one screen on a throwaway route, switchable by a URL parameter, using the existing components.

Keep state in memory, skip tests and polish, and name the files so a reader sees they are throwaway.

When the question is answered, record the answer and the decision in the design document, including the transition table when the question was a state model. Remove the prototype from the working branch.
