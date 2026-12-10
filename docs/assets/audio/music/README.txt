YOUR SONGS
==========
Put song files (MP3) in this folder and list them in songs.json. Each name can have one song or a list:

  "desert": ["Desert Highway1.mp3", "Desert Highway2.mp3"]

Names the game looks for:
  menu      menus, garage, job board and results
  pursuit   when the police are chasing you
  rival     rival races
  mountain, desert, coastal, forest, country, night, neon
            that road's own songs (races, jobs and free drive)
  drive     any road without its own songs

The free-drive radio plays every song listed here, shuffled, one after another.

How songs play:
  - one of the name's songs is picked at random (not the one you heard last time)
  - it starts somewhere in the middle part of the song and fades in over 2.5 seconds
  - near the end it crossfades into the other song from the start, so there is no gap
  - after a police chase the road song picks up where it left off

Anything without songs plays the built-in tune. Keep names exactly as the files are spelled.
