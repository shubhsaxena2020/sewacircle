# task-10: Elderly care visits (synthetic)

**Brief (hi):** शनिवार सुबह रसूलाबाद में बुज़ुर्गों से मिलने जाना है। परामर्श या स्वास्थ्य जानकारी वाला, अवधी बोलने वाला और गाड़ी वाला चाहिए।

Slot: sat_morning. District: Kanpur Dehat, Rasulabad. Max travel: 25 km. Minors allowed: yes, with guardian consent.

| role_id | role | people | any of these skills | min level | essential? | safety-critical (only host-confirmed skill counts; needs a standby) |
|---|---|---|---|---|---|---|
| role-01 | Care volunteer | 1 | Counselling and psychosocial support, Health education and awareness | 1 | yes | no |
| role-02 | Local-language liaison | 1 | Awadhi speaker (local-language liaison) | 1 | yes | no |
| role-03 | Driver | 1 | Driving / transport (has vehicle) | 1 | yes | yes |

Only people who opted in to this drive may be picked (column `opted_in_drives`). One person, one role.
Fill `roster-task-10.csv`: one row per person, `standby` = yes for a backup. If the drive cannot be staffed, write that in `can_run` = no and say what is missing in `note`.
