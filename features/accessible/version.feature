Feature: The version that a visitor gets
  As a visitor
  I want the version that suits my screen, and I want the site to remember when I choose the other one
  So that I can start work at once on any device

  Scenario Outline: A phone or a tablet gets the accessible version
    Given a <device> screen of <width> by <height>
    When I go to "<address>"
    Then I am at "<arrival>"
    And the full version was never drawn

    Examples:
      | device | width | height | address              | arrival                         |
      | touch  | 360   | 740    |                      | accessible/                     |
      | touch  | 740   | 360    | bowditch/            | accessible/bowditch/            |
      | touch  | 390   | 844    | least-squares/       | accessible/least-squares/       |
      | touch  | 820   | 1180   | grid-transformation/ | accessible/grid-transformation/ |

  Scenario Outline: A desktop or a laptop gets the full version
    Given a <device> screen of <width> by <height>
    When I go to "<address>"
    Then I am at "<address>"

    Examples:
      | device | width | height | address        |
      | mouse  | 1920  | 1080   |                |
      | mouse  | 1366  | 768    | bowditch/      |
      | mouse  | 683   | 768    | least-squares/ |

  Scenario: A very narrow window, or a desktop at 400% zoom, gets the accessible version
    Given a mouse screen of 320 by 256
    When I go to "bowditch/"
    Then I am at "accessible/bowditch/"

  Scenario: An address of the accessible version opens the accessible version on every screen
    Given a mouse screen of 1366 by 768
    When I go to "accessible/least-squares/"
    Then I am at "accessible/least-squares/"

  Scenario Outline: Every page has a link to the same page in the other version
    Given a mouse screen of 1366 by 768
    When I go to "<full>"
    And I follow the link to the other version
    Then I am at "accessible/<full>"
    When I follow the link to the other version
    Then I am at "<full>"

    Examples:
      | full                 |
      |                      |
      | bowditch/            |
      | least-squares/       |
      | grid-transformation/ |

  Scenario: A desktop user who chose the accessible version keeps it
    Given a mouse screen of 1366 by 768
    When I go to "bowditch/"
    And I follow the link to the other version
    And I go to "least-squares/"
    Then I am at "accessible/least-squares/"

  Scenario: A phone user who chose the full version keeps it
    Given a touch screen of 360 by 740
    When I go to "bowditch/"
    And I follow the link to the other version
    Then I am at "bowditch/"
    When I go to "accessible/least-squares/"
    Then I am at "least-squares/"
    When I follow the link to the other version
    And I go to "bowditch/"
    Then I am at "accessible/bowditch/"

  Scenario: The rest of the address goes with the visitor
    Given a touch screen of 360 by 740
    When I go to "least-squares/?example=loop-traverse"
    Then I am at "accessible/least-squares/"
    And the page says "6 stations"

  Scenario: A browser that keeps nothing can still use both versions
    Given a touch screen of 360 by 740
    And the browser does not keep data
    When I go to "bowditch/"
    And I follow the link to the other version
    Then I am at "bowditch/"
    When I go from this page to "least-squares/"
    Then I am at "least-squares/"

  Scenario Outline: Without JavaScript the visitor stays on the page and can go to the other version
    Given a touch screen of 360 by 740
    And JavaScript is off
    When I go to "<address>" without waiting
    Then the page explains that it needs JavaScript
    And there is a plain link to "<other>"

    Examples:
      | address              | other                              |
      | bowditch/            | accessible/bowditch/               |
      | accessible/bowditch/ | bowditch/                          |
      |                      | accessible/                        |

  Scenario: A traverse is the same in both versions
    Given a mouse screen of 1366 by 768
    When I go to "bowditch/?example=link-traverse"
    And I follow the link to the other version
    Then the page says "6 stations"
    When I open the page "station/1"
    And I type "135.180" in "Distance to the next station (metres)"
    And I follow the link to the other version
    Then the cell "rows.1.dist" of the full version holds "135.180"

  Scenario: The version that the visitor needs opens without a connection
    Given a touch screen of 360 by 740
    When I go to "bowditch/?example=link-traverse"
    And the site is kept on the device
    And the connection is lost
    And I go to "least-squares/"
    Then I am at "accessible/least-squares/"
    When I open the page "results"
    Then the heading is "Results: pass"
