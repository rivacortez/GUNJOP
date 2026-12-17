"""Pure analytics: functions over rows (lists of dicts), no I/O, no database.

Both the live path (rows read from the source DB) and the tests call these same
functions, so the live payloads have the same shape as the published snapshots.
"""
