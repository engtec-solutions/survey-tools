Feature: Mistakes in the accessible version
  As a user who cannot see the whole screen
  I want each mistake explained in words, at the top of the page and at its box
  So that I can find it and correct it

  Background:
    Given a touch screen of 360 by 740

  Scenario: Missing values are listed at the top, and the list has the focus
    When I go to "accessible/bowditch/"
    And I open the page "point/start"
    And I press the button "Save and continue"
    Then the errors are:
      | Enter a name for the start point.                |
      | Enter the Easting of the start point in metres.  |
      | Enter the Northing of the start point in metres. |
    And the focus is on the list of errors
    And the title of the page starts with "Error: "
    And "Easting (metres)" has the error "Enter the Easting of the start point in metres."
    When I press the error "Enter the Easting of the start point in metres."
    Then the focus is on "Easting (metres)"

  Scenario Outline: A wrong value is explained as in the full version, and it is kept
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "<page>"
    And I type "<value>" in "<box>"
    And I press the button "Save and continue"
    Then "<box>" has the error "<message>"
    And "<box>" holds "<value>"
    And the focus is on the list of errors

    Examples:
      | page        | box                           | value   | message                                         |
      | station/1   | Degrees                       | 400     | must be less than 360                           |
      | station/1   | Minutes                       | 75      | Minutes must be a whole number                  |
      | station/1   | Seconds                       | 61      | less than 60                                    |
      | station/1   | Minutes                       |         | Enter the minutes                               |
      | station/1   | Degrees                       | abc     | Enter degrees, minutes and seconds              |
      | station/1   | Distance to the next station (metres)       | 112,919 | Use a point for the decimals                    |
      | station/1   | Distance to the next station (metres)       | -5      | must be more than 0                             |
      | station/2   | Name of the station           | T1      | used more than once                             |
      | point/start | Easting (metres)              | north   | Enter a number                                  |
      | limits      | Limit for one angle (seconds) | 0       | must be from 0.1 to 3600                        |

  Scenario: The errors go when the values are right
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "station/1"
    And I type "75" in "Minutes"
    And I press the button "Save and continue"
    And I type "46" in "Minutes"
    And I press the button "Save and continue"
    Then the heading is "Stations and observations"
    And the title of the page starts with "Stations"

  Scenario: The results list what is wrong, with a link to each value
    When I go to "accessible/bowditch/?example=link-traverse"
    And I open the page "station/1"
    And I type "75" in "Minutes"
    And I open the page "results"
    Then the heading is "Results: not ready"
    And the page says "Correct this value"
    When I press the link "Angle at T1"
    Then "Minutes" has the error "Minutes must be a whole number"
    And the focus is on "Minutes"

  Scenario: A common point with a mistake
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "common/1"
    And I type "463332,654" in "Easting in National grid"
    And I type "" in "Northing in Site grid"
    And I press the button "Save and continue"
    Then the errors are:
      | Use a point for the decimals, not a comma.     |
      | Enter the Northing in Site grid, in metres.    |

  Scenario Outline: A file that cannot be used is refused, and nothing is lost
    When I go to "accessible/<tool>/?example=<example>"
    And I open the page "<page>"
    And I choose the file "notes.txt" in "<box>" with:
      """
      Dear all, please find attached
      """
    And I press the button "Open the file"
    Then "<box>" has the error "<message>"
    And the focus is on the list of errors

    Examples:
      | tool                | example       | page   | box                   | message                            |
      | bowditch            | link-traverse | files  | Traverse file         | not a traverse file                |
      | grid-transformation | site-grid     | files  | Transformation file   | not a transformation file          |
      | grid-transformation | site-grid     | points | CSV file or text file | no coordinates that can be read    |

  Scenario: No file is chosen
    When I go to "accessible/bowditch/"
    And I open the page "files"
    And I press the button "Open the file"
    Then the errors are:
      | Choose a traverse file. |

  Scenario: A problem is reported from the page where it is seen
    When I go to "accessible/bowditch/?example=link-traverse"
    And I press the link "Report a problem"
    Then the heading is "Report a problem"
    When I press the link "Open the form on GitHub"
    Then the errors are:
      | Write what happened. |
    When I type "The ratio is wrong" in "What happened?"
    And I press the link "Open the form on GitHub"
    Then GitHub is opened with "Bowditch traverse, accessible version: The ratio is wrong"
    And the report has "station_ids"
    When I press the check box "Include my data"
    Then the report does not have "station_ids"
