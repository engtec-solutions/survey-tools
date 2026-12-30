Feature: Converting coordinates in the accessible version
  As a site engineer with a phone or a screen reader
  I want to enter the common points and convert my list one step at a time
  So that I can get site grid coordinates in the field

  Background:
    Given a touch screen of 360 by 740

  Scenario: A transformation is entered on a phone and one point is converted
    When I go to "accessible/grid-transformation/"
    And I press the link "Common points"
    And I press the link "Add a common point"
    And I enter:
      | Name                         | A   |
      | Easting in National grid     | 0   |
      | Northing in National grid    | 0   |
      | Easting in Site grid         | 100 |
      | Northing in Site grid        | 200 |
    And I press the button "Save and add another point"
    And I enter:
      | Name                         | B   |
      | Easting in National grid     | 100 |
      | Northing in National grid    | 0   |
      | Easting in Site grid         | 200 |
      | Northing in Site grid        | 200 |
    And I press the button "Save and add another point"
    And I enter:
      | Name                         | C       |
      | Easting in National grid     | 100     |
      | Northing in National grid    | 100     |
      | Easting in Site grid         | 200     |
      | Northing in Site grid        | 300.004 |
    And I press the button "Save and continue"
    Then the heading is "Common points"
    When I open the page "results"
    Then the heading is "Transformation: pass"
    When I open the page "add"
    And I enter:
      | Name     | P1 |
      | Easting  | 10 |
      | Northing | 20 |
    And I press the button "Add the point"
    And I press the link "See the converted points"
    Then the heading is "Converted points"
    And the page says "109.99"

  Scenario: The results are those of the full version, to the last digit
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "results"
    Then the results are the same as in the full version of "grid-transformation" with "site-grid"
    When I open the page "converted"
    Then the CSV file is the same as in the full version

  Scenario: A CSV file is opened, converted and taken away
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "points"
    And I choose the file "points.csv" in "CSV file or text file" with:
      """
      Name,Code,Y,X
      P1,MH,318406.917,463218.442
      """
    And I press the button "Open the file"
    Then the message says "1 point from points.csv"
    When I open the page "converted"
    Then the page says "999.999"
    And the CSV file has the line "P1,MH,318406.917,463218.442,999.999,2000.001"

  Scenario: The user chooses how the new coordinates are written
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "export"
    And I choose "In place of the old ones"
    And I choose "2" from the list "Decimals"
    And I press the button "Save and continue"
    Then the heading is "Converted points"
    And the CSV file has the line "GL-A1,1000.00,2000.00,72.382,GL,Gridline A/1"

  Scenario: The columns can be changed
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "columns"
    And I choose "Northing" from the list "Column with the Easting"
    And I press the button "Save and continue"
    Then the errors are:
      | Choose different columns for the Easting and the Northing. |
    When I choose "Easting" from the list "Column with the Northing"
    And I press the button "Save and continue"
    Then the transformation has the columns 0, 2 and 1

  Scenario: The tool says when the points are in the other grid
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "points"
    And I open the details "Paste points from a spreadsheet"
    And I type this in "Points":
      """
      P1|1000|2000
      P2|1010|2010
      """
    And I press the button "Paste the points"
    Then the page says "These points look like Site grid coordinates"
    When I press the button "Convert from Site grid to National grid"
    Then the page does not say "These points look like"
    When I open the page "converted"
    Then the page says "463218.443"

  Scenario: A point that does not fit is named, and can be switched off
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "common/2"
    And I type "1134.291" in "Easting in Site grid"
    And I press the button "Save and continue"
    And I open the page "results"
    Then the heading is "Transformation: fail"
    When I press the link "STN3"
    And I press the check box "Use this point for the transformation"
    And I press the button "Save and continue"
    And I open the page "results"
    Then the heading is "Transformation: pass"

  Scenario: The scale can be entered
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "settings"
    And I choose "Enter the scale"
    And I press the button "Save and continue"
    Then the errors are:
      | Enter the scale factor. |
    When I type "1.00035" in "Scale factor"
    And I press the button "Save and continue"
    And I open the page "results"
    Then the page says "1.000350000"

  Scenario: The transformation is saved as a file and opened again
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "files"
    And I press the button "Save as a file"
    And I press the button "Start a new transformation"
    And I open the page "files"
    And I choose the saved file in "Transformation file"
    And I press the button "Open the file"
    Then the message says "is open"
    And the page says "4 points"

  Scenario: A long list is shown in parts
    When I go to "accessible/grid-transformation/?example=site-grid"
    And I open the page "points"
    And I choose a file of 50000 points in "CSV file or text file"
    And I press the button "Open the file"
    And I open the page "converted"
    Then the page says "Points 1 to 20 of 50 000"
    When I press the link "Next page"
    Then the page says "Points 21 to 40 of 50 000"
    And the focus is on the heading
