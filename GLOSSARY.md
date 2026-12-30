# Bible Hub API

Domain model for fetching, parsing, and querying Scripture passages, original-language word analysis, lexicon entries, and concordances from BibleHub for AI agents.

## Language

**Translation**:
A published rendering of Scripture in a specific language and edition (for example, `BSB`, `ESV`, `NIV`, `NASB`, `KJV`).
_Avoid_: Source text, version, edition

**Passage**:
A canonical Scripture unit within a single chapter—an entire chapter, a single verse, or a contiguous verse range—addressed by a normalized book, chapter, and optional verse bounds (for example, `John 1:1–5`).
_Avoid_: Reference string, snippet, pericope

**Strong's Number**:
A canonical lexicon identifier prefixed by original testament language—`G` for Greek (`G3056`) and `H` for Hebrew or Biblical Aramaic (`H7225`)—with an optional lowercase homograph suffix (for example, `H1254a`).
_Avoid_: Word ID, Strong's code, lexicon ID

**Interlinear Token**:
A single original-language word occurrence within a verse, pairing its inflected surface form, transliteration, English gloss, morphological parsing tag, and **Strong's Number**.
_Avoid_: Word, term, gloss

**Verse Analysis**:
The structured original-language breakdown of a single verse, consisting of its ordered **Interlinear Tokens** and optional supplementary views (such as critical manuscript texts or **Translation**-aligned lexicon tables).
_Avoid_: Interlinear page, text analysis, verse lexicon

**Lexicon Entry**:
The comprehensive word-study record for a single **Strong's Number**, aggregating its lexical summary, Strong's Exhaustive Concordance entry, HELPS Word-studies (Greek), NAS Exhaustive Concordance translation counts, scholarly lexicon (Thayer's Greek Lexicon or Brown-Driver-Briggs Hebrew Lexicon), and Topical Lexicon.
_Avoid_: Strong's page, dictionary entry, definition

**Concordance Entry**:
The indexed list of biblical occurrences where a **Strong's Number** appears across Scripture, grouped with verse references and contextual excerpts.
_Avoid_: Search results, references, usage list
