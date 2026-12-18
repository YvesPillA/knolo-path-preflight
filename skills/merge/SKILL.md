---
name: merge
description: Distinguish a directory spelling merger from the loss of two same-named files.
---

# Folders coalesce distinct children

Request review when different source folder spellings share a destination node under the target rules. Compare the original spelling of the component at that depth. An ancestor spelling change does not create a new warning at every child.

FX/room.wav and fx/wind.wav share one folder under ASCII folding. Both file names survive. The grouping may still matter to a session editor. Ask whether the owners intended those groups to merge.

If the children also compare equal, report both the folder merge and the blocking file overlap. HOLD takes precedence over REVIEW. If grouping must survive, give the folders distinct names and update references before repeating the check.
