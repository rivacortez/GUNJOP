"""Discovery agent: a tool-calling analyst over the read-only source, behind an evidence gate.

The model only chooses hypotheses and calls allowlisted tools (brecha.discovery.tools) that wrap
the Python analytics. It never writes SQL, never executes anything on the operation and its text
is accepted only if every number traces to a cited tool result.
"""
