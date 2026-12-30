Feature: Access for every user
  As a user with a disability, an old phone or a small screen
  I want pages that meet WCAG 2.2 level AA
  So that I can do the whole job myself

  # "every state" is: empty, filled in, with errors, and with results.
  Scenario Outline: Every page passes the automatic checks for WCAG 2.2 AA in every state
    Given a <device> screen of <width> by <height>
    Then every page of "<tool>" passes the checks in every state

    Examples:
      | device | width | height | tool                |
      | touch  | 360   | 740    | front page          |
      | touch  | 360   | 740    | bowditch            |
      | touch  | 360   | 740    | least-squares       |
      | touch  | 360   | 740    | grid-transformation |
      | mouse  | 1366  | 768    | front page          |
      | mouse  | 1366  | 768    | bowditch            |
      | mouse  | 1366  | 768    | least-squares       |
      | mouse  | 1366  | 768    | grid-transformation |

  # 320 px is also a screen of 1280 px at 400% zoom. 768 px is a tablet.
  Scenario Outline: No page scrolls sideways and nothing is cut off
    Given a <device> screen of <width> by <height>
    And the font is <font>
    Then every page of "<tool>" fits the width in every state

    Examples:
      | device | width | height | font   | tool                |
      | touch  | 320   | 568    | usual  | front page          |
      | touch  | 320   | 568    | usual  | bowditch            |
      | touch  | 320   | 568    | usual  | least-squares       |
      | touch  | 320   | 568    | usual  | grid-transformation |
      | touch  | 320   | 568    | wide   | front page          |
      | touch  | 320   | 568    | wide   | bowditch            |
      | touch  | 320   | 568    | wide   | least-squares       |
      | touch  | 320   | 568    | wide   | grid-transformation |
      | touch  | 360   | 740    | usual  | bowditch            |
      | touch  | 360   | 740    | wide   | least-squares       |
      | touch  | 390   | 844    | usual  | grid-transformation |
      | touch  | 390   | 844    | wide   | bowditch            |
      | touch  | 768   | 1024   | usual  | bowditch            |
      | touch  | 768   | 1024   | usual  | least-squares       |
      | touch  | 768   | 1024   | wide   | least-squares       |
      | touch  | 768   | 1024   | wide   | grid-transformation |
      | mouse  | 1366  | 768    | wide   | least-squares       |
      | touch  | 320   | 568    | spaced | bowditch            |
      | touch  | 320   | 568    | spaced | least-squares       |
      | touch  | 320   | 568    | spaced | grid-transformation |
      | touch  | 360   | 740    | double | bowditch            |
      | touch  | 360   | 740    | double | grid-transformation |

  Scenario: The Bowditch tool is used with the keyboard only
    Given a mouse screen of 1366 by 768
    When I go to "accessible/bowditch/"
    And with the keyboard only I enter the traverse of the example "link-traverse"
    Then the heading is "Results: pass"
    And the page says "1 in 56 825"

  Scenario: The least squares tool is used with the keyboard only
    Given a mouse screen of 1366 by 768
    When I go to "accessible/least-squares/"
    And with the keyboard only I enter the traverse of the example "loop-traverse"
    Then the heading is "Results: pass"

  Scenario: The grid transformation tool is used with the keyboard only
    Given a mouse screen of 1366 by 768
    When I go to "accessible/grid-transformation/"
    And with the keyboard only I enter the common points of the example and convert "GL-A1"
    Then the page says "999.999"
    And the page says "2000.001"

  Scenario: A new page starts at its heading
    Given a touch screen of 360 by 740
    When I go to "accessible/bowditch/?example=link-traverse"
    And I press the link "Start point"
    Then the focus is on the heading
    And the top of the page is in view
    And the title of the page starts with "Start point"

  Scenario: The keyboard can skip to the main content
    Given a mouse screen of 1366 by 768
    When I go to "accessible/bowditch/"
    And I press the key "Tab"
    Then the focus is on the link "Skip to the main content"
    When I press the key "Enter"
    Then the focus is in the main content

  Scenario: The Back button of the browser goes to the last page
    Given a touch screen of 360 by 740
    When I go to "accessible/bowditch/?example=link-traverse"
    And I press the link "Stations and observations"
    And I press the link "Change T1"
    And I go back in the browser
    Then the heading is "Stations and observations"

  Scenario: Focus is always visible, also with the colours of the user
    Given a mouse screen of 1366 by 768
    When I go to "accessible/bowditch/?example=link-traverse"
    Then every control on the pages "station/1, limits, files, results" shows its focus
    When the user has forced colours
    Then every control on the pages "station/1, limits, files, results" shows its focus

  Scenario: The report is printed with every table
    Given a mouse screen of 1366 by 768
    When I go to "accessible/least-squares/?example=link-traverse"
    And I open the page "results"
    And I print the page
    Then every table was open for the printer

  Scenario: The site asks no other site for anything
    Given a touch screen of 360 by 740
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "results"
    Then every request was to this site
