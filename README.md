# Penaltı

Two-player penalty shootout in the browser: against the computer, two players on one phone, or online with a friend using an invite link. Players pick a team (name and shirt colors). The interface is in Turkish. No build step; online play loads the Firebase SDK from a CDN.

| File | Contents |
|---|---|
| `rules.js` | Teams, shot outcomes, shootout scoring, computer player |
| `app.js` | User interface |
| `online.js` | Rooms, sync, chat and quick emojis |
| `database.rules.json` | Firebase Realtime Database security rules |
| `test.js` | Rule tests: `node test.js` |

## Online play
Needs a Firebase project: put its web config in `online.js`, enable Anonymous sign-in in Firebase Authentication and publish `database.rules.json`.

The browser of the player who creates the room runs the match. The guest cannot see the creator's choice in advance, but the room creator could see the guest's with developer tools. The match pauses while the creator's page is closed and resumes when it is reopened.
