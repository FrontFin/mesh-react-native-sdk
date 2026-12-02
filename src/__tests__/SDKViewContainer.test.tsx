import React from 'react';
import { render } from '@testing-library/react-native';

const mockedUseColorScheme = jest.fn();

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => {
  return {
    default: mockedUseColorScheme,
  };
});

import { SDKViewContainer } from '../components/SDKViewContainer';
import { View } from 'react-native';

describe('SDKViewContainer', () => {
  mockedUseColorScheme.mockReturnValue('light');

  test('renders correctly', () => {
    const component = render(<SDKViewContainer>SDKViewContainer Content</SDKViewContainer>);
    const { getByTestId } = component;

    expect(getByTestId('link-connect-view-component')).toBeTruthy();

    const snapshot = component.toJSON();
    expect(snapshot).toMatchSnapshot();
  });



  test('renders child component correctly', () => {
    const component = render(<SDKViewContainer><View testID={"child-element"}>Test</View></SDKViewContainer>);
    const { getByTestId } = component;

    expect(getByTestId('link-connect-view-component')).toBeTruthy();
    expect(getByTestId('child-element')).toBeTruthy();
  });

  test('uses the color of the theme', () => {
    const dark = render(<SDKViewContainer isDarkTheme>x</SDKViewContainer>);
    expect(dark.getByTestId('link-connect-view-component').props.style.backgroundColor).toBe('#1C1C1C');

    const light = render(<SDKViewContainer isDarkTheme={false}>x</SDKViewContainer>);
    expect(light.getByTestId('link-connect-view-component').props.style.backgroundColor).toBe('#F9F9F9');
  });
});
