Feature: Converting coordinates between two grids in the browser
  As a site engineer
  I want to enter the common points, drop in a file and take the converted file away
  So that I can set out from national grid coordinates on the site grid

  Scenario Outline: The tool fills the screen without a scroll bar on the page
    Given a screen of <width> by <height>
    When I open the "grid-transformation" tool with the example "site-grid"
    And the font is <font>
    Then the page does not scroll
    And the common points, the list, the plan and the results are all visible
    And no heading or value is cut off

    Examples:
      | width | height | font  |
      | 1920  | 1080   | usual |
      | 1366  | 768    | usual |
      | 1920  | 1080   | wide  |
      | 1366  | 768    | wide  |

  Scenario: Common points are pasted, and a file is dropped on the page
    Given I open the "grid-transformation" tool
    When I select "common.0.id"
    And I paste this block in the selected cell:
      """
      A|0|0|100|200
      B|100|0|200|200
      C|100|100|200|300.004
      """
    Then the verdict is "Pass"
    When I open the file "points.csv" with:
      """
      Name,Code,Y,X
      P1,MH,20,10
      """
    Then the list says "1 point, points.csv"
    And the results show "Site grid E"
    And the results show "109.99"

  Scenario: A point that does not fit is flagged, and switching it off shows its effect
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I select "common.2.eb"
    And I type "1134.291"
    And I press "Enter"
    Then the verdict is "Fail"
    And point 3 is marked as the worst
    And the results say "The point that fits worst is STN3"
    When I switch point 3 on or off
    Then the verdict is "Pass"
    When I press "Ctrl+z"
    Then the verdict is "Fail"

  Scenario: Two points are not checked
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I switch point 3 on or off
    And I switch point 4 on or off
    Then the verdict is "No check"
    And the residual of point 1 in E is "0.0"

  Scenario: The tool says when the points are in the other grid
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I paste this list:
      """
      P1|1000|2000
      P2|1010|2010
      """
    Then the list says "2 points"
    And a warning says "These points look like Site grid coordinates"
    When I follow the link in the warning
    Then there is no warning
    And the results show "463218.443"

  Scenario: The plan is drawn in either grid, with the lines of the other
    Given I open the "grid-transformation" tool with the example "site-grid"
    Then the plan has the value "463200 E"
    And the plan has the value "1000 E"
    When the plan is drawn in "b"
    Then the plan has the value "1100 E"
    And the plan has the value "463300 E"

  Scenario: The grids have the names that the user types
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I select "systems.1"
    And I type "Plot 7"
    Then the direction says "National grid → Plot 7"
    And the results show "National grid to Plot 7"

  Scenario: Points are typed one at a time
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I add the point "NEW", "463218.442", "318406.917"
    Then the list says "21 points"

  Scenario: A long file stays quick to work with
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I open a file of 50000 points
    Then the list says "50 000 points"
    And the results show "The first 500 of 50 000 points"
    And a changed value is shown in less than 1000 ms

  Scenario: The transformation and the list are there on the next visit
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I load the page again
    Then the list says "20 points, site-points.csv"
    And the cell "common.3.id" holds "STN4"

  Scenario: The report has the parameters, the residuals and the points
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I print the report
    Then the report shows "Warehouse site grid"
    And the report shows "1.000365584"
    And the report shows "Foul manhole, 1200 dia"
