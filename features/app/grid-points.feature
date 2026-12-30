Feature: Common points of a grid transformation
  As a site engineer
  I want to type or paste the points that I know in both grids
  So that the tool can find the transformation and show how well the points fit

  # In the blocks below a | is the tab between two spreadsheet cells.

  Scenario: Common points are pasted from a spreadsheet
    Given a new grid transformation
    When I paste these common points at 0,0:
      """
      |National grid||Site grid|
      Point|E|N|E|N
      A|463192.818|318401.941|978.412|1985.307
      B|463332.654|318339.285|1131.685|1982.946
      """
    Then the transformation is "done"
    And "common.0.id" holds "A"
    And "common.1.nb" holds "1982.946"
    And the scale is near 1.000365

  Scenario: The second grid is pasted beside the first one
    Given a new grid transformation
    When I paste these common points at 0,0:
      """
      A|0|0
      B|100|0
      """
    Then the transformation is "incomplete"
    When I paste these common points at 0,3:
      """
      10|20
      110|20
      """
    Then the transformation is "done"

  Scenario: There is always an empty row for the next point
    Given the example transformation
    Then there are 5 rows of common points
    When I set "common.4.id" to "STN5"
    Then there are 6 rows of common points

  Scenario: One point is not enough
    Given a new grid transformation
    When I paste these common points at 0,0:
      """
      A|0|0|10|20
      """
    Then the transformation is "incomplete"
    And the problem is "at least two points"

  Scenario Outline: A wrong value is explained at its cell
    Given the example transformation
    When I set "<cell>" to "<value>"
    Then the transformation is "<status>"
    And the cell "<cell>" has the problem "<message>"

    Examples:
      | cell        | value       | status     | message                        |
      | common.1.ea | 463332,654  | wrong      | Use a point for the decimals   |
      | common.1.id | STN1        | wrong      | used more than once            |
      | common.1.nb |             | incomplete | Enter the Northing in Site grid |
      | tolerance   | 0           | wrong      | from 0.1 to 100000             |
      | systems.1   | National grid | wrong    | must have different names      |

  Scenario: A point that is switched off can be unfinished
    Given the example transformation
    When I set "common.4.id" to "STN5"
    Then the transformation is "incomplete"
    When I switch off point 5
    Then the transformation is "done"

  Scenario: A block of common points is copied with its residuals, and cleared
    Given the example transformation
    When I copy the common points from 0,0 to 1,2
    Then the copied text is:
      """
      STN1|463192.818|318401.941
      STN2|463332.654|318339.285
      """
    When I clear the common points from 0,1 to 0,6
    Then "common.0.id" holds "STN1"
    And "common.0.eb" holds ""

  Scenario: The transformation is saved as a file and opened again
    Given the example transformation
    When I set "mode" to "entered"
    And I set "scale" to "1.00035"
    And I switch off point 2
    Then saving and opening gives the same transformation

  Scenario: The grids have the names that the user gives them
    Given the example transformation
    When I set "systems.1" to "Plot 7"
    Then the results mention "Plot 7"
    And the results do not mention the grid "Site grid"

  Scenario: The results have the parameters and the residuals
    Given the example transformation
    Then the check "Largest residual" is a pass
    And the fact "Scale K" is "1.000365584"
    And the fact "Scale − 1" is "365.6 ppm"
    And the fact "Rotation θ" is "23°15′08.92″"

  Scenario: The worst point is flagged when the tolerance is exceeded
    Given the example transformation
    When I set "common.2.eb" to "1134.260"
    Then the check "Largest residual" is a fail
    And the point to check first is in row 3

  Scenario: Two points have no check
    Given the example transformation
    When I switch off point 3
    And I switch off point 4
    Then the check "Largest residual" has nothing to compare

  Scenario: The formulas in the results give the converted position
    Given the example transformation
    Then the worked example agrees with the calculation
    When I set "direction" to "b_to_a"
    Then the worked example agrees with the calculation
