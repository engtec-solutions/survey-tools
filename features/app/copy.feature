Feature: Copying blocks of cells
  As a surveyor
  I want to copy, cut and clear blocks of cells as I do in Excel
  So that I can move observations between the tool and my spreadsheets

  # In the blocks below a | is the tab between two spreadsheet cells.
  # The columns of the observations are 0 Station, 1 From, to, 2 Observed angle and 3 Distance.

  Scenario: A block is copied as it is shown, with the column that is worked out
    Given the example "link-traverse"
    When I copy the observations from 0,0 to 2,3
    Then the clipboard has:
      """
      CP1|CP3, T1|89°57′41″|112.919
      T1|CP1, T2|228°46′57″|135.166
      T2|T1, T3|130°17′36″|126.166
      """

  Scenario: Control points are copied without their titles
    Given the example "link-traverse"
    When I copy the control points from 0,0 to 1,2
    Then the clipboard has:
      """
      CP1|4512.386|3207.941
      CP3|4389.720|3351.208
      """

  Scenario Outline: What is copied can be pasted back in the same place
    Given the example "<example>"
    When I copy the <table> from <from> to <to>
    And I paste it in the <table> at <from>
    Then the paste changed nothing
    When the block has been through a spreadsheet
    And I paste it in the <table> at <from>
    Then the paste changed nothing

    Examples:
      | example        | table          | from | to  |
      | link-traverse  | observations   | 0,0  | 5,3 |
      | link-traverse  | observations   | 1,0  | 3,1 |
      | link-traverse  | observations   | 1,0  | 1,3 |
      | link-traverse  | observations   | 2,1  | 4,3 |
      | link-traverse  | observations   | 0,1  | 5,2 |
      | link-traverse  | observations   | 0,2  | 5,3 |
      | link-traverse  | observations   | 0,2  | 5,2 |
      | link-traverse  | observations   | 3,3  | 5,3 |
      | loop-traverse  | observations   | 0,0  | 5,3 |
      | link-traverse  | control points | 0,0  | 3,2 |
      | link-traverse  | control points | 1,1  | 2,2 |

  Scenario: A whole traverse goes to a new one
    Given the example "link-traverse"
    When I copy the observations from 0,0 to 5,3
    And I start a new traverse
    And I paste it in the observations at 0,0
    Then there are 6 rows
    And "rows.4.angle" still holds "130°17′46″"
    And "rows.4.dist" still holds "134.105"
    And "end.id" still holds "CP2"

  Scenario: Some rows of an unfinished traverse are pasted back without a loss of rows
    Given a new traverse
    When I paste this block at "name" in row 0:
      """
      A|90 00 10|100.010
      B|90 00 10|100.020
      """
    And I copy the observations from 0,0 to 2,3
    And I paste it in the observations at 0,0
    Then there are 5 rows
    And the paste changed nothing

  Scenario: Wrong values and empty cells are copied as they are
    Given the example "link-traverse"
    When I enter "north" in "rows.1.angle"
    And I enter "" in "rows.1.dist"
    And I copy the observations from 1,0 to 2,3
    And I paste it in the observations at 1,0
    Then the paste changed nothing

  Scenario: Clearing a block empties only the cells that can be changed
    Given the example "link-traverse"
    When I clear the observations from 1,1 to 2,3
    Then "rows.1.angle" is empty
    And "rows.2.dist" is empty
    And "rows.1.name" still holds "T1"
    When I undo
    Then "rows.1.angle" still holds "228°46′57″"
    And "rows.2.dist" still holds "126.166"

  Scenario: Clearing the last row of a closed loop keeps the name of the start
    Given the example "loop-traverse"
    When I clear the observations from 5,0 to 5,3
    Then "rows.5.angle" is empty
    And the traverse is "incomplete"
    And "start.id" is not empty

  Scenario: One value pasted on a block goes in its first cell
    Given the example "link-traverse"
    When I copy the observations from 3,3 to 3,3
    And I paste it in the observations at 1,3
    Then "rows.1.dist" still holds "145.020"
