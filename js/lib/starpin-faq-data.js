/*
  starpin-faq-data.js  -  js/lib/starpin-faq-data.js

  Starpin FAQ - translatable data file, same shape as faq-data.js.
  To translate: copy this file, change STARPIN_FAQ.lang, replace the 'q' and 'a'
  strings, keep the structure identical, and load your translated file instead.

  Tone: clear, conversational, and lightly curious. Let the idea supply the
  interest rather than overselling it. Explain how to play, then describe
  privacy in plain language.
  The privacy answers are held to a "literally true" standard - they must stay
  accurate for the current provisional trial. Deep technical detail belongs in a
  separate "under the hood" page, not here. If the code changes in a way that
  makes a privacy answer untrue, fix the answer in the same commit.
*/
(function (global) {
  'use strict';

  var STARPIN_FAQ = {
    lang: 'en',
    title: 'What on Earth is a Starpin?',
    sections: [

      {
        id: 'the-strange-idea',
        title: 'How Starpin works',
        items: [
          {
            id: 'what-is-starpin',
            q: 'What is Starpin?',
            a: `<p>Starpin maps stars to places on Earth.</p>
<p>Every star can be matched to a point on the ground. As the Earth turns, there is a moment each day when the star is directly overhead at that point. Starpin puts these places on a map so you can visit and collect them.</p>
<p>A starpin might fall in a park, beside a road, on a beach, on a farm, or somewhere much harder to reach. Some will be wonderfully inconvenient. When you reach one, you can bag it and add it to your Starpin log.</p>`
          },
          {
            id: 'how-map-works',
            q: 'How does the map work?',
            a: `<p>Starpin uses a system called HEALPix to divide the whole Earth into a grid. HEALPix was originally designed for astronomy, to map the whole sky in equal-area pieces, which is why the same grid fits the sky and the ground so naturally.</p>
<p>Lines of longitude converge towards the poles, so an ordinary latitude-longitude grid does not divide the Earth evenly. HEALPix covers it with equal-area, diamond-shaped pieces instead. Each piece has the same area, wherever it lies on the globe.</p>
<p>This grid is what Starpin uses to match stars to places on the ground.</p>`
          },
          {
            id: 'what-is-cornerstone',
            q: 'What is a cornerstone?',
            a: `<p>A cornerstone is a point where the corners of the HEALPix grid pieces meet.</p>
<p>Starpins come from stars; cornerstones come from the geometry of the grid itself. You can collect both. A cornerstone may look like an ordinary patch of pavement or field, but it marks an exact meeting point in the grid.</p>`
          },
          {
            id: 'what-are-tiers',
            q: 'What are tiers?',
            a: `<p>Tiers are different levels of detail in the grid.</p>
<p>At a low tier, the Earth is divided into a small number of very large pieces. At each higher tier, every piece divides again. The grid becomes finer and its cornerstones become more closely spaced. Low-tier cornerstones are part of a sparse, planet-wide pattern; higher-tier ones are more numerous and usually easier to reach.</p>`
          }
        ]
      },


      {
        id: 'the-view',
        title: 'The map and the sky',
        items: [
          {
            id: 'what-am-i-seeing',
            q: 'What am I looking at?',
            a: `<p>A map of the ground, with the sky laid underneath it.</p>
<p>Switch between <strong>Ground</strong> and <strong>Sky</strong> to choose what lies under the streets: aerial imagery, or a photograph of the stars whose starpins are on this patch of ground. Both are drawn at the same scale: one arcsecond of sky is about 31 metres of ground, wherever you are.</p>
<p>At street level you are looking at a very small piece of sky. A human hair held at arm's length covers about 20 arcseconds, or roughly 600 metres of ground.</p>`
          },
          {
            id: 'mirrored',
            q: 'Why is the sky mirrored?',
            a: `<p>Because it is lying on the ground. Looking up, east is on your left; on a map, east is on the right. To make every star sit exactly on its starpin, the sky is flipped east to west, the way a picture on a glass ceiling would look from above.</p>
<p>This means constellations appear reversed compared with the real sky. Tap the <strong>Look up</strong> button to turn the view over and see the sky the right way round, as it would appear overhead.</p>`
          },
          {
            id: 'the-circles',
            q: 'What are the circles and glows?',
            a: `<p><strong>Yellow rings</strong> are starpins. Each ring is the catch circle: 3 arcseconds of sky, or about 93 metres of ground. Get within it and the visit counts. Tap a star to see whether a mapped street or path passes through its circle. That comes from OpenStreetMap, so treat it as a hint rather than a promise.</p>
<p><strong>Amber glows</strong> are cornerstones. The rarer the cornerstone, the larger and brighter its glow, because rarer ones are spread further apart.</p>
<p>Anything you have already bagged turns <strong>green</strong>, and the <strong>blue dot</strong> is you.</p>`
          },
          {
            id: 'patches',
            q: 'What are the teal patches?',
            a: `<p>Every cornerstone is a corner of a patch of the grid. Collect all four corners of a patch and it lights up: it turns <strong>teal</strong> on your map.</p>
<p>Patches come in three sizes, about 400 metres, 800 metres and 1.6 kilometres across, and the map outlines the size that suits how far you are zoomed in. A patch you have started glows: it gets a bright edge, an empty ring on each corner still to collect, a solid disc with a tick on each corner you have, and a badge such as <strong>3 of 4 · medium</strong> saying how many of its corners you have. Where a started patch sits inside another, only the badge of the one nearer lighting is shown. The shading leaves a clear window round every starpin, so the sky photograph or the street inside its ring shows through. If the shading makes the streets hard to read, the diamond button beside Ground and Sky turns it off; the edges, corner markers and badges stay. The brighter the glow, the closer it is to lighting.</p>
<p>Neighbouring patches share corners, so each one you light makes the next cheaper. When every small patch inside a bigger one is lit, the bigger one turns a deeper teal. Patches are worked out from your log, so walks you made before this feature existed count too.</p>
<p>A lit patch with a starpin you have collected inside it is <strong>starlit</strong>: it takes a warm gold tint and a gold glow round its edge. It does not matter which came first. Light a patch and collect a star in it months later, or the other way round, and it becomes starlit either way. A star inside a small patch is also inside the medium and large patches around it, so it can starlight all three. Your log counts starlit cells as part of your cells, and marks each one with a gold star.</p>`
          },
          {
            id: 'what-next',
            q: 'What does “What should I do next?” suggest?',
            a: `<p>On the <strong>Go</strong> tab, choose whether you are on foot, on a bike or on an e-bike and how long you have, 15, 30 or 60 minutes, and Starpin suggests a whole route plus up to three single outings.</p>
<p>The route, at the top, fills the time you have with as many corners and starpins as fit, in an order that does not double back. Its stops are numbered on the map; tap one to skip it, and the route is rebuilt without it. Short of time once you are on your way? <strong>skip</strong>, beside <strong>stop</strong> in the bar that says what you are following, drops the stop you are heading for and goes on to the next. Following it, the compass switches between cornerstone and starpin as each stop comes up, and the dashed line goes to the stop you are on. The single outings below it are each a different kind:</p>
<ul>
<li><strong>Finish something:</strong> the corner, or pair of corners, that does most for patches you have already started. Lighting a patch counts most, then taking one to 3 of 4. A patch that already holds a starpin you have collected counts for more, because lighting it makes it starlit.</li>
<li><strong>New ground:</strong> the nearest corner where you have not started any small patch yet.</li>
<li><strong>A starpin:</strong> one you have not collected, with brighter, rarer stars preferred, and stars inside patches you have lit preferred again, because collecting one makes those patches starlit.</li>
</ul>
<p>The best thing to finish is also on the map all the time, marked <strong>next</strong>, in gold when finishing it makes a patch starlit. It uses the same choices of time, on foot or by bike, and where you finish. Tap it to set off.</p>
<p>Press <strong>Take me there</strong> and the compass guides you to it, while the map above shows where it is, with a dashed line from you to it. The map draws that line to whatever the compass is pointing at, so on a bike, or over aerial photos, you can follow the map instead. A pair is guided one corner at a time. <strong>Route in maps</strong> opens the whole trip in Google Maps or Apple Maps, with walking or cycling directions.</p>
<p>Suggestions can also be <strong>on the way</strong> somewhere. Choose one of your saved places, such as <strong>to home</strong> or <strong>to work</strong>, and Starpin plans from where you are to there, or <strong>to the pin</strong> to plan towards a pin dropped on the Place tab. The time you choose is then extra time: how much longer than going straight there you are happy to take, so a corner right on your way costs almost nothing. A suggestion can take you well off your usual route, but never backwards: every stop leaves you at least as close to where you are going as you were. It is a good way to vary a route you travel often. When the last stop is collected, the dashed line on the map carries on to your destination, and <strong>more on the way</strong> finds the next thing ahead.</p>
<p>To save a place, use <strong>save this place</strong> on the Place tab and give it a name. It takes whatever that tab is showing: a dropped pin, the middle of the map, or an address you paste in, so you can save it from anywhere. You can keep up to eight. Saving under a name you already use moves that place; <strong>rename</strong> and <strong>forget</strong> appear when you choose it on the Go tab. Saved places are kept on your phone only and never shared.</p>
<p>Times include the trip back to where you started, at an easy 4 km/h on foot, a relaxed 12 km/h by bike or 20 km/h on an e-bike, with 30% added because streets are never straight and half a minute for each stop. The e-bike figures were checked against real commutes: Starpin's estimates came within about 6% of door-to-door times, and going out of the way for four or five corners added three or four minutes. They are still worked out as the crow flies, so a river or a motorway between you and a corner can make the real trip longer. On a bike, check the compass or map only when you have stopped. As ever, the arrow shows direction, not a safe or legal route.</p>`
          },
          {
            id: 'blurry-sky',
            q: 'Why do the stars look blurry close up?',
            a: `<p>The sky photographs come from sky surveys, whose detail runs out long before a map's does. Each pixel of the survey covers about 25 metres of ground, so at street level the stars go soft.</p>
<p>A bright star also looks bigger than a faint one. That is the telescope, not the star: its light spreads further across the photograph. The star itself is far too small to see as a disc.</p>`
          },
          {
            id: 'four-words',
            q: 'What are the four words?',
            a: `<p>They are another way of writing where you are. Starpin names a small patch of ground, about six metres across, with four words from the BIP39 wordlists, a set of open word lists chosen to be easy to read aloud and hard to confuse. The words sit on the same equal-area grid, HEALPix, as everything else in Starpin.</p>
<p>It is not what3words. The lists are free to use and anyone can decode the words. There are eleven languages: the ten official BIP39 lists, plus a German community list. Starpin uses your device's language where it can.</p>
<p>The three digits after the dot are a checksum. If a word is misheard or mistyped, the digits will not match and Starpin will say so rather than take you somewhere else. You can leave them off, but then the words are unchecked.</p>
<p>You can paste almost anything into the address box: words in any of those languages, ordinary coordinates, a Google or Apple Maps link, or a Geosonify code or link. If the same words make sense in more than one language, Starpin asks which you meant.</p>`
          },
          {
            id: 'compass',
            q: 'Why does it ask about motion and orientation?',
            a: `<p>So Starpin can point you towards a target from the way you are facing. The compass is on by default.</p>
<p>On an iPhone, the permission can only be requested after you tap something, so Starpin asks the first time you tap. Depending on your version of iOS, it may ask again on later visits. You can turn the compass off with the <strong>Compass</strong> button in <strong>Go</strong>, and it will stay off.</p>`
          },
          {
            id: 'cards',
            q: 'What\u2019s on a find\u2019s card?',
            a: `<p>A starpin card shows the star's own patch of sky laid on the ground beneath it, with the streets, the catch circle, and the direction you approached from. The glow behind it shows how bright the star is.</p>
<p>A cornerstone card shows the grid lines over the surrounding streets, glowing more strongly the rarer the cornerstone is.</p>
<p>Both cards name the place in the style used locally, such as a suburb, city and country. If a find is at sea, the card names the nearest sea and settlement instead.</p>`
          }
        ]
      },
      {
        id: 'going-out',
        title: 'Finding and logging Starpins',
        items: [
          {
            id: 'how-log',
            q: 'How do I log a visit?',
            a: `<p>Tap <strong>Use my location</strong> so Starpin can determine where you are, then bag the target.</p>
<p>If you are close enough (within about 93 metres of a starpin or cornerstone), Starpin records a visit. If not, you can save your closest approach instead: a keepsake for a corner in bush, behind a fence or across a river, saying you got that close. It doesn’t collect anything or count towards a cell. The record is made from the location fix on your device, so you do not need an internet connection at the moment you arrive.</p>
<p>Following a suggestion, Starpin tracks your location by itself and stops when you finish or press <strong>stop</strong>, so the compass and map keep up without draining your battery the rest of the time. Tracking also pauses whenever the app is out of sight. <strong>Track me</strong> turns it on for good, and the locate button on the map finds you once and centres the map.</p>`
          },
          {
            id: 'gaia-dr4',
            q: 'Why did some of my finds change their names?',
            a: `<p>Starpin's stars come from the European Space Agency's <strong>Gaia</strong> catalogue. Since December 2026 Starpin uses Gaia's fourth data release (DR4), which measures about two billion stars more precisely than the third release (DR3) it used before.</p>
<p>Gaia numbers its stars afresh in each release, so the same star can have a different number in DR4. When the map shows a star you collected under DR3 (or all at once, with the <em>Move … DR3 finds to Gaia DR4</em> button in the Log tab), Starpin checks for exactly one DR4 star in the same place (within half an arcsecond, about 15 metres on the ground) with the same brightness. If it finds one, your find takes the DR4 name. The visit, when it happened and where you stood stay exactly as they were. Your log keeps the original DR3 record and notes how closely the two matched, and the find's card shows the DR3 name it was <em>found as</em>.</p>
<p>If the match is not clear, the find keeps its DR3 name and still counts.</p>
<p>New finds are DR4. On the rare day DR4 cannot be reached, Starpin shows DR3 stars instead and says so. Anything you bag then is a DR3 find, and it moves to DR4 in the same way once the map can see it there.</p>`
          },
          {
            id: 'log-split',
            q: 'Why did my log change into four tiles?',
            a: `<p>For your first 25 finds the log is one list, a card for each. After that a single list gets long, so the <strong>Log</strong> tab becomes a summary: your counts of starpins, cornerstones, cells and rare finds, and your five most recent finds. Tap a count to open everything of that kind. Starpins and cornerstones are listed one line each; tap one to open it. Cells shows lit cells, starlit first, then every cell you have started, nearest to lighting first, with <strong>guide me</strong> beside each, and any large patches you have lit, which are not counted as cells. Your phone's back gesture returns to the summary.</p>`
          },
          {
            id: 'culmination',
            q: 'What\u2019s a culmination?',
            a: `<p>A star's culmination is the moment when it stands directly overhead at its own place on Earth. It happens once every sidereal day (about 23 hours 56 minutes), so the time drifts about four minutes earlier each day.</p>
<p>Be standing on the spot at that moment and you, the ground beneath you, and a star perhaps thousands of light years away are lined up exactly. Light that may have left that star centuries or millennia ago is falling straight down onto the one place on Earth that belongs to it, and you are standing in it.</p>
<p>It is the rarest thing you can do in Starpin. The <strong>Countdown</strong> tab counts down to it, and a visit made at culmination is recorded as one, set apart in your log from an ordinary visit.</p>`
          },
          {
            id: 'drive-by',
            q: 'What is drive-by mode?',
            a: `<p>Drive-by mode can record a visit when you pass close enough to a target while travelling by bike, or as a passenger in a bus or car.</p>
<p>A timer counts down the seconds to your closest approach, so you know when to press the <strong>Bag</strong> button. The find still counts, but it is marked as a drive-by so your log records how it happened.</p>
<p>If you are driving, leave it to a passenger.</p>`
          }
        ]
      },

      {
        id: 'sharing',
        title: 'Groups and sharing',
        items: [
          {
            id: 'what-are-groups',
            q: 'What are groups?',
            a: `<p>Groups let family or friends share selected finds with one another.</p>
<p>When a group member looks at a starpin or cornerstone, they can see who else in the group has visited it. Your private log remains separate. Only the finds you choose to share are copied to the group.</p>`
          },
          {
            id: 'make-group',
            q: 'How do I make a group?',
            a: `<p>Open <strong>Groups</strong>, give the group a name, and tap <strong>Create group &amp; get link</strong>.</p>
<p>Starpin creates an invitation that you can send to the people you want to join. You can also choose the name you will use within that group. This is the name other members will see beside your shared finds.</p>`
          },
          {
            id: 'join-group',
            q: 'How do I join one?',
            a: `<p>Open the invitation link. If the person who created the group sent its secret code separately, Starpin will ask you to enter that as well.</p>
<p>Once you have joined, the group appears in your Groups tab.</p>`
          },
          {
            id: 'share-find',
            q: 'How do I share a find?',
            a: `<p>After you bag something, Starpin gives you the option to share it. You can also share an earlier find from your Log or from the target itself.</p>
<p>A target may have several related records, such as a closest approach, a later visit, and a culmination. Starpin shows these together so you can choose which records to share. Nothing is shared until you tap <strong>Share</strong>.</p>`
          },
          {
            id: 'old-finds',
            q: 'Can I share something I found ages ago?',
            a: `<p>Yes. Your own log is the master copy, and you can share any find stored in it.</p>`
          },
          {
            id: 'who-in-charge',
            q: 'Who\u2019s in charge of a group?',
            a: `<p>For now, nobody. This version has no accounts, administrators, approval queues, or moderators. Anyone with the group's invitation and secret can take part.</p>
<p>Only give the invitation and secret to people you trust. A separate version with more management controls is planned for clubs, classes, and organisations.</p>`
          },
          {
            id: 'leave-group',
            q: 'Can I leave a group?',
            a: `<p>Yes. Tap <strong>Leave group</strong> to remove the group from your device. This does not affect your own Starpin log.</p>
<p>Anything you previously shared may remain in the group and on other members' devices.</p>`
          },
          {
            id: 'duplicate-names',
            q: 'Why do two groups have the same name?',
            a: `<p>Group names do not have to be unique. If you belong to two groups called "Family", Starpin shows an identifier beside each one so you can tell them apart. The identifier is only a label; it is not the group's secret.</p>`
          }
        ]
      },

      {
        id: 'your-data',
        title: 'Your data',
        items: [
          {
            id: 'where-kept',
            q: 'Where are my finds kept?',
            a: `<p>Your Starpin log is stored on your device. It is your record of the places you have visited.</p>
<p>Group sharing does not replace or modify that log. When you share something, Starpin sends an encrypted copy to the group. Records received from a group are stored separately and cannot overwrite your own finds.</p>`
          },
          {
            id: 'encrypted',
            q: 'Is group sharing encrypted?',
            a: `<p>Yes. Shared finds are encrypted on your device before they are sent. The group's invitation information and secret code are needed to derive the keys that can read them. The storage service receives the encrypted data, not the readable visit.</p>`
          },
          {
            id: 'can-starpin-read',
            q: 'Can Starpin read my private group finds?',
            a: `<p>The storage service does not receive your visit as readable text, coordinates, or a place name. It stores encrypted data and does not hold the key needed to read it.</p>
<p>It can still see some technical information about connections, including whether data was read or written and approximately when. Starpin encrypts the content of private group records; it does not conceal every trace of network activity.</p>`
          },
          {
            id: 'other-groups',
            q: 'Can another group see ours?',
            a: `<p>No. Membership of one private group does not provide access to any other group. There is no public directory of Starpin groups, their members, or their finds. You can see only the groups you belong to and the records shared with them.</p>`
          },
          {
            id: 'invite-leaks',
            q: 'What if someone gets our group invite?',
            a: `<p>Anyone who has both the invitation information and the secret can read the group's shared finds and add new ones. If these details reach someone you do not trust, the current trial version cannot remove that person's access. Create a new group and invite the remaining members instead.</p>`
          },
          {
            id: 'can-others-delete',
            q: 'Can another member delete my finds?',
            a: `<p>No other member can delete anything from your own log. Ordinary group members also cannot edit or remove shared records once they have been stored.</p>
<p>Your personal log is still data stored on a device and may be lost if the device is lost, damaged, or cleared. Keep a backup if you want to preserve your Starpin history.</p>`
          },
          {
            id: 'presence',
            q: 'Does sharing prove somebody really went there?',
            a: `<p>Not yet. A Starpin record includes the location fix reported by that person's device, but this version does not provide cryptographic proof that the person was at the target. Members of a private group must therefore trust one another.</p>`
          },
          {
            id: 'privacy-policy',
            q: 'Is there a formal privacy policy?',
            a: `<p>Yes. The <a href="privacy.html">privacy policy</a> sets out, in one place and in formal terms, what Starpin handles, where it goes, and who can see it. Schools and parents may find it the easier document to work from.</p>`
          },
          {
            id: 'what-is-sent',
            q: 'What does Starpin send over the internet?',
            a: `<p>Your log stays on your device. To draw the map and the sky, Starpin asks these services for pictures and names of the area you are looking at:</p>
<ul>
<li><strong>OpenFreeMap</strong> for the streets, coasts, and borders, and <strong>OpenStreetMap</strong> or <strong>Esri</strong> for ground imagery.</li>
<li><strong>GAVO Data Centre, Heidelberg</strong> for the star catalogue (Gaia DR4), and <strong>CDS Strasbourg</strong> for the sky photographs. If you fill in details for finds logged before December 2026, their Gaia DR3 entries come from CDS, GAVO, or VizieR's copies at Harvard and in South Africa.</li>
<li><strong>OpenStreetMap's Overpass</strong> service, when you tap a starpin's ring on the sky view, to see whether a mapped street or path reaches it.</li>
<li><strong>OpenStreetMap's Nominatim</strong> for the place name on a find's card. Starpin asks once, the first time you open that card, and keeps the answer on your device.</li>
</ul>
<p>None of these receives your log. Each receives the area it is asked about. When the map is centred on you, that area is roughly where you are. Like any website, they also see your internet address.</p>
<p>The app's code and fonts are also downloaded from public code libraries and Google Fonts. Group sharing uses a separate storage service, described above.</p>`
          },
          {
            id: 'finished',
            q: 'Is this finished?',
            a: `<p>No. Starpin is still a trial, and its sharing system is being tested separately from the main app. Your own Starpin log remains the primary record of your finds. Group sharing and its supporting features may change as they are tested and developed.</p>`
          }
        ]
      }

    ]
  };

  global.STARPIN_FAQ = STARPIN_FAQ;
  if (typeof module !== 'undefined' && module.exports) module.exports = STARPIN_FAQ;

})(typeof self !== 'undefined' ? self : this);
