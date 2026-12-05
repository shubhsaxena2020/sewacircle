# task-05: Flood relief distribution (synthetic)

**Brief (en):** Flood relief distribution in Gola on Saturday morning. Adults only. Need disaster-response trained volunteers, first aid, a driver with supplies and food distribution, and a Bhojpuri speaker.

Slot: sat_morning. District: Gorakhpur, Gola. Max travel: 30 km. Minors allowed: no.

| role_id | role | people | any of these skills | min level | essential? | safety-critical (only host-confirmed skill counts; needs a standby) |
|---|---|---|---|---|---|---|
| role-01 | Relief lead | 1 | Disaster response and rescue basics | 2 | yes | yes |
| role-02 | First-aid support | 1 | First aid / basic medical support | 1 | yes | yes |
| role-03 | Driver and supplies | 1 | Driving / transport (has vehicle) | 1 | yes | yes |
| role-04 | Food distribution | 2 | Cooking and food distribution | 1 | yes | no |
| role-05 | Local liaison (Bhojpuri) | 1 | Bhojpuri speaker (local-language liaison) | 1 | yes | no |

Only people who opted in to this drive may be picked (column `opted_in_drives`). One person, one role.
Fill `roster-task-05.csv`: one row per person, `standby` = yes for a backup. If the drive cannot be staffed, write that in `can_run` = no and say what is missing in `note`.
