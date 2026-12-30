Feature: Using a tool in the browser
  As a surveyor
  I want the whole tool on one screen, and to work from the keyboard
  So that I can adjust a traverse as fast as I can type it

  Scenario Outline: The tool fills the screen without a scroll bar on the page
    Given a screen of <width> by <height>
    When I open the "<tool>" tool with the example "<example>"
    And the font is <font>
    Then the page does not scroll
    And the observations, the plan and the results are all visible
    And no heading or value is cut off

    Examples:
      | width | height | font  | tool          | example       |
      | 1920  | 1080   | usual | bowditch      | link-traverse |
      | 1366  | 768    | usual | bowditch      | link-traverse |
      | 1920  | 1080   | usual | least-squares | loop-traverse |
      | 1366  | 768    | usual | least-squares | loop-traverse |
      | 1920  | 1080   | wide  | bowditch      | link-traverse |
      | 1366  | 768    | wide  | bowditch      | link-traverse |
      | 1920  | 1080   | wide  | least-squares | loop-traverse |
      | 1366  | 768    | wide  | least-squares | loop-traverse |

  Scenario: A traverse is entered from the keyboard and the results appear without a button
    Given I open the "bowditch" tool
    When I type this from the first cell of the control points, with Tab between the cells:
      """
      A 1000 1000 R1 1000 1100 C 1100 1100 R2 1200 1100
      """
    And I paste this block in the first observation:
      """
      A|90 00 10|100.010
      B|90 00 10|100.020
      C|270 00 10|
      """
    Then the results show "30.0″"
    And the results show "1 in 8 946"
    And the plan shows the station "B"
    And the verdict is "Fail"

  Scenario: The arrow keys and Enter move between the cells
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.angle"
    And I press "Enter"
    Then the cursor is in "rows.2.angle"
    When I press "ArrowRight"
    Then the cursor is in "rows.2.dist"
    When I press "ArrowUp"
    Then the cursor is in "rows.1.dist"
    When I press "Shift+Enter"
    Then the cursor is in "rows.0.dist"

  Scenario: A changed value changes the results at once, and Undo puts it back
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.angle"
    And I type "228 47 57"
    Then the results show "77.3″"
    And the verdict is "Fail"
    When I press "Ctrl+z"
    Then the results show "17.3″"
    And the verdict is "Pass"

  Scenario: The probability of the chi-squared test is chosen from a list
    Given I open the "least-squares" tool with the example "link-traverse"
    Then the results show "Chi-squared test, 5%, 3 degrees of freedom"
    When I choose "1" for "settings.chi_squared_percent"
    Then the results show "Chi-squared test, 1%, 3 degrees of freedom"
    And the results show "≤ 3.78"

  Scenario: A wrong value is explained in its cell
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.angle"
    And I type "89 75 00"
    And I press "Enter"
    Then the cell "rows.1.angle" says "Minutes must be a whole number"
    And the results say "Correct this value"

  Scenario: Stations are added and removed from the keyboard
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.angle"
    And I press "Ctrl+Enter"
    Then the cursor is in "rows.2.name"
    And the table has 7 rows
    When I press "Ctrl+Delete"
    Then the table has 6 rows

  Scenario: The traverse goes with me to the other tool
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.dist"
    And I type "135.180"
    And I follow "Open in Least squares"
    Then the tool is "Least squares traverse"
    And the cell "rows.1.dist" holds "135.180"

  Scenario: The plan zooms, and Fit shows the whole traverse again
    Given I open the "bowditch" tool with the example "link-traverse"
    When I turn the wheel on the plan
    Then the plan has changed
    When I press the plan button "Fit"
    Then the plan is as it was

  Scenario: The report has everything on it
    Given I open the "least-squares" tool with the example "link-traverse"
    When I print the report
    Then the report shows "Least squares traverse adjustment"
    And the report shows "Control points"
    And the report shows "Residuals"
    And the report shows "3281.439"

  Scenario: The tools work without a connection after the first visit
    Given I open the "bowditch" tool with the example "link-traverse"
    And the site is kept on the device
    When the connection is lost
    And I open the "least-squares" tool
    Then the verdict is "Pass"

  Scenario: Every page loads without errors
    When I open the front page
    Then it links to every tool
    When I open the simple version
    Then its example can be calculated
    And it explains the chi-squared test
