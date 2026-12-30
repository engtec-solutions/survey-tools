Feature: Pasting from a spreadsheet
  As a surveyor
  I want to paste a block of cells from Excel
  So that I do not type my observations again

  # In the blocks below a | is the tab between two spreadsheet cells.

  Scenario: Station, angle and distance fill a new traverse
    Given a new traverse
    When I paste this block at "name" in row 0:
      """
      CP1|89 57 41|112.919
      T1|228 46 57|135.166
      T2|130 17 36|126.166
      CP2|260 49 32|
      """
    Then there are 4 rows
    And "rows.2.angle" still holds "130°17′36″"
    And "rows.2.dist" still holds "126.166"
    And "end.id" still holds "CP2"

  Scenario: Titles are left out
    Given a new traverse
    When I paste this block at "name" in row 0:
      """
      Station|Angle|Distance
      CP1|89 57 41|112.919
      T1|228 46 57|135.166
      CP2|260 49 32|
      """
    Then there are 3 rows
    And "start.id" still holds "CP1"

  Scenario: Degrees, minutes and seconds in three columns become one angle
    Given a new traverse
    When I paste this block at "angle" in row 0:
      """
      89|57|41|112.919
      228|46|57|135.166
      130|17|36|126.166
      """
    Then "rows.0.angle" still holds "89°57′41″"
    And "rows.1.dist" still holds "135.166"

  Scenario: A block that is longer than the table adds stations
    Given the example "link-traverse"
    When I paste this block at "dist" in row 4:
      """
      134.105
      99.5
      88.25
      """
    Then there are 7 rows
    And "rows.5.dist" still holds "99.500"

  Scenario: A single value is an ordinary paste
    Then "112.919" is not a block

  Scenario: Control points can be pasted
    Given a new traverse
    When I paste this block at "id" of the control point "start":
      """
      CP1|4512.386|3207.941
      CP3|4389.720|3351.208
      CP2|5073.219|3402.664
      CP4|5190.447|3297.185
      """
    Then "end_ref.n" still holds "3297.185"
    And "start_ref.id" still holds "CP3"
