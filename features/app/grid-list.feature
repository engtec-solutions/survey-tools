Feature: Converting a list of points
  As a site engineer
  I want to open any CSV file and get it back in the other grid
  So that I do not have to change the file first

  Background:
    Given the example transformation

  Scenario: The example list is converted and every other column is kept
    When I open the example list
    Then the list has 20 points
    And the columns are 0, 1 and 2
    And the first lines of the export are:
      """
      Point,Easting,Northing,Level,Code,Description,Site grid E,Site grid N
      GL-A1,463218.442,318406.917,72.382,GL,Gridline A/1,999.999,2000.001
      """
    And the export has the line "MH01,463209.095,318404.536,72.408,MH,\"Foul manhole, 1200 dia\",992.348,1994.121"

  Scenario: The new coordinates can take the place of the old ones
    When I open the example list
    And I set "output" to "replace"
    And I set "decimals" to "2"
    Then the first lines of the export are:
      """
      Point,Easting,Northing,Level,Code,Description
      GL-A1,1000.00,2000.00,72.382,GL,Gridline A/1
      """

  Scenario Outline: The columns are found from the titles
    When I open a list with the text "<text>"
    Then the columns are <point>, <easting> and <northing>
    And the list has 1 points

    Examples:
      | text                                                | point | easting | northing |
      | Name,Y,X\nA,2,1                                     | 0     | 2       | 1        |
      | Code;Point No;Northing (m);Easting (m)\nMH;7;2;1    | 1     | 3       | 2        |
      | E\tN\tZ\n1\t2\t3                                    | -1    | 0       | 1        |
      | Description,Level,OS East,OS North,Pt\nKerb,5,1,2,K | 4     | 2       | 3        |
      | X_Coord,Y_Coord,ID\n1,2,A                           | 2     | 0       | 1        |

  Scenario Outline: Without titles the columns are found from the values
    When I open a list with the text "<text>"
    Then the columns are <point>, <easting> and <northing>

    Examples:
      | text                                                                  | point | easting | northing |
      | 1,463218.442,318406.917,72.4,GL\n2,463219.442,318407.917,72.5,GL      | 0     | 1       | 2        |
      | 1,318406.917,463218.442,72.4,GL\n2,318407.917,463219.442,72.5,GL      | 0     | 2       | 1        |
      | 463218.442,318406.917\n463219.442,318407.917                          | -1    | 0       | 1        |
      | A  463218.442  318406.917\nB  463219.442  318407.917                  | 0     | 1       | 2        |

  Scenario: Lines above the titles are kept
    When I open a list with the text "Job 1234\n\nPoint,E,N\nA,463218.442,318406.917\n"
    Then the list has 1 points
    And the export is "Job 1234\n\nPoint,E,N,Site grid E,Site grid N\nA,463218.442,318406.917,999.999,2000.001\n"

  Scenario: Rows without a position are kept and counted
    When I open a list with the text "Point,E,N\nA,463218.442,318406.917\nB,,\nC,463218.442,none"
    Then the list has 3 points
    And 2 rows have no position
    And the export has the line "C,463218.442,none,,"

  Scenario: A decimal comma is read and written
    When I open a list with the text "Pt;E;N\nA;463218,442;318406,917"
    Then the export has the line "A;463218,442;318406,917;999,999;2000,001"

  Scenario: The site grid is converted to the national grid
    When I set "direction" to "b_to_a"
    And I open a list with the text "Point,E,N\nA,1000,2000"
    Then the export has the line "A,1000,2000,463218.443,318406.916"

  Scenario: A list in the wrong grid is recognised
    When I open a list with the text "Point,E,N\nA,1000,2000\nB,1100,2050"
    Then the list is in the other grid
    When I set "direction" to "b_to_a"
    Then the list is not in the other grid

  Scenario: One point is typed
    When I add the point "A" at "463218.442", "318406.917"
    Then the export is "Point,Easting,Northing,Site grid E,Site grid N\r\nA,463218.442,318406.917,999.999,2000.001\r\n"

  Scenario: A file without coordinates is refused
    When I open a list with the text "Dear all,\nplease find attached"
    Then there is no list

  Scenario: A long list is converted completely and quickly
    When I open a list of 50000 points
    Then the list has 50000 points
    And the last line of the export is converted
    And it takes less than 3 seconds
    And the table shows 500 of them, and copying the whole table copies all of them
