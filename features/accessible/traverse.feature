Feature: Adjusting a traverse in the accessible version
  As a surveyor with a phone or a screen reader
  I want to enter a traverse one question at a time
  So that I can adjust it without a large screen, a mouse or good sight

  Background:
    Given a touch screen of 360 by 740

  Scenario: A traverse is entered on a phone from the first page to the result
    When I go to "accessible/bowditch/"
    Then the task "Start point" is "Not started"
    When I press the link "Name and type"
    And I type "Yard" in "Name of the traverse (optional)"
    And I press the button "Save and continue"
    Then the heading is "Start point"
    When I enter:
      | Name              | A    |
      | Easting (metres)  | 1000 |
      | Northing (metres) | 1000 |
    And I press the button "Save and continue"
    Then the heading is "Start reference point"
    When I enter:
      | Name              | R1   |
      | Easting (metres)  | 1000 |
      | Northing (metres) | 1100 |
    And I press the button "Save and continue"
    Then the heading is "End point"
    When I enter:
      | Name              | C    |
      | Easting (metres)  | 1100 |
      | Northing (metres) | 1100 |
    And I press the button "Save and continue"
    Then the heading is "End reference point"
    When I enter:
      | Name              | R2   |
      | Easting (metres)  | 1200 |
      | Northing (metres) | 1100 |
    And I press the button "Save and continue"
    Then the heading is "Stations and observations"
    When I press the link "Change A (start)"
    And I enter:
      | Degrees                                      | 90      |
      | Minutes                                      | 00      |
      | Seconds                                      | 10      |
      | Distance to the next station (metres)        | 100.010 |
    And I press the button "Save and add a station after this one"
    Then the heading is "New station"
    When I enter:
      | Name of the station                          | B       |
      | Degrees                                      | 90      |
      | Minutes                                      | 00      |
      | Seconds                                      | 10      |
      | Distance to the next station (metres)        | 100.020 |
    And I press the button "Save and continue"
    And I press the link "Change C (end)"
    And I enter:
      | Degrees | 270 |
      | Minutes | 00  |
      | Seconds | 10  |
    And I press the button "Save and continue"
    And I press the link "See the results"
    Then the heading is "Results: fail"
    And the page says "30.0″"
    And the page says "1 in 8 946"

  Scenario Outline: The results are those of the full version, to the last digit
    When I go to "accessible/<tool>/?example=<example>"
    And I open the page "results"
    Then the results are the same as in the full version of "<tool>" with "<example>"
    And the CSV file is the same as in the full version

    Examples:
      | tool          | example       |
      | bowditch      | link-traverse |
      | bowditch      | loop-traverse |
      | least-squares | link-traverse |
      | least-squares | loop-traverse |

  Scenario Outline: The heading of the results says whether the traverse passes
    When I go to "accessible/<tool>/?example=link-traverse"
    And I open the page "limits"
    And I type "<value>" in "<setting>"
    And I press the button "Save and continue"
    And I press the link "Results"
    Then the heading is "Results: <verdict>"

    Examples:
      | tool          | setting                                       | value | verdict |
      | bowditch      | Limit for one angle (seconds)                 | 10    | pass    |
      | bowditch      | Limit for one angle (seconds)                 | 5     | fail    |
      | bowditch      | Smallest accuracy ratio, 1 in                 | 60000 | fail    |
      | least-squares | Largest standardised residual                 | 4     | pass    |
      | least-squares | Largest standardised residual                 | 1.5   | fail    |

  Scenario: The probability of the chi-squared test is chosen from a list
    When I go to "accessible/least-squares/?example=link-traverse"
    And I open the page "limits"
    And I choose "1%"
    And I press the button "Save and continue"
    And I press the link "Results"
    Then the page says "≤ 3.78"
    And the page says "Chi-squared test, 1%, 3 degrees of freedom"

  Scenario Outline: An angle can be typed in any form that the full version accepts
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "station/1"
    And I enter:
      | Degrees | <degrees> |
      | Minutes | <minutes> |
      | Seconds | <seconds> |
    And I press the button "Save and continue"
    Then the traverse holds "<angle>" in "rows.1.angle"

    Examples:
      | degrees    | minutes | seconds | angle         |
      | 228        | 46      | 57      | 228°46′57″    |
      | 228        | 5       | 7.5     | 228°05′07.5″  |
      | 228        | 46.5    |         | 228°46′30″    |
      | 228.7825   |         |         | 228°46′57″    |
      | 228 46 57  |         |         | 228°46′57″    |
      | 228°46'57" |         |         | 228°46′57″    |
      | 228-46-57  |         |         | 228°46′57″    |

  Scenario: Every number brings up a keyboard for numbers
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "station/1"
    Then "Degrees" has a keyboard for "decimal"
    And "Seconds" has a keyboard for "decimal"
    And "Distance to the next station (metres)" has a keyboard for "decimal"
    And "Name of the station" has a keyboard for "text"

  Scenario: A coordinate can be negative although the keyboard of a phone has no minus
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "point/start"
    And I open the details "If a coordinate is negative"
    And I press the button "Change the sign of the Easting"
    Then "Easting (metres)" holds "-4512.386"

  Scenario: A station is removed, and Undo brings it back
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "stations"
    And I press the button "Remove T2"
    Then the message says "T2 is removed"
    And the focus is on the message
    And the traverse has 5 rows
    When I press the button "Undo"
    Then the traverse has 6 rows

  Scenario: Observations are pasted from a spreadsheet
    When I go to "accessible/bowditch/"
    And I open the page "stations"
    And I open the details "Paste observations from a spreadsheet"
    And I type this in "Stations, angles and distances":
      """
      A|90 00 10|100.010
      B|90 00 10|100.020
      C|270 00 10|
      """
    And I press the button "Paste the observations"
    Then the message says "3 rows are pasted"
    And the traverse holds "100.020" in "rows.1.dist"

  Scenario: A traverse is saved as a file and opened again
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "files"
    And I press the button "Save as a file"
    Then the saved file is the example "link-traverse"
    When I press the button "Start a new traverse"
    Then the message says "New traverse"
    When I open the page "files"
    And I choose the saved file in "Traverse file"
    And I press the button "Open the file"
    Then the message says "is open"
    And the traverse has 6 rows

  Scenario: The traverse goes with me to the other tool
    When I go to "accessible/bowditch/?example=link-traverse"
    And I press the link "Use this traverse in Least squares traverse"
    Then I am at "accessible/least-squares/"
    And the page says "6 stations"

  Scenario: Least squares names the observation to check first, with a link to it
    When I go to "accessible/least-squares/?example=link-traverse"
    And I open the page "station/1"
    And I type "135.366" in "Distance to the next station (metres)"
    And I press the button "Save and continue"
    And I open the page "results"
    Then the heading is "Results: fail"
    And the page says "The observation most likely to be wrong is Distance T1 to T2"
    When I press the link "Distance T1 to T2"
    Then the focus is on "Distance to the next station (metres)"

  Scenario: The program explains what is still needed
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "station/2"
    And I type "" in "Distance to the next station (metres)"
    And I open the page "results"
    Then the heading is "Results: not ready"
    And the page says "One value is still needed"
    When I press the link "Distance from T2"
    Then the focus is on "Distance to the next station (metres)"
